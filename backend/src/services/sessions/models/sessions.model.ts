import { pool } from '../../../db/pool';
import { HttpError } from '../../../middleware/http-error';
import type { CreateSessionInput } from '../controllers/session-input';

export type SessionStatus = 'OPEN' | 'CLOSED';

export interface AttendanceSession {
  id: string;
  course_id: string;
  staff_id: string;
  room_lat: number;
  room_lng: number;
  geofence_radius_m: number;
  wifi_subnet: string | null;
  hall_id: string | null;
  hall_name: string | null;
  status: SessionStatus;
}

export interface OwnedSessionState {
  id: string;
  status: SessionStatus;
}

export interface ClosedAttendanceSession {
  id: string;
  status: 'CLOSED';
  closed_at: string;
}

export async function createAttendanceSession(
  staffId: string,
  input: CreateSessionInput,
): Promise<AttendanceSession> {
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const assignment = await client.query<{ staff_id: string }>(
      `SELECT staff.staff_id::text
         FROM identity.staff AS staff
         JOIN academic.lecturer_courses AS assignment
           ON assignment.staff_id = staff.staff_id
        WHERE staff.staff_id = $1::bigint
          AND assignment.course_id = $2::bigint
          AND staff.is_active = TRUE
        FOR SHARE OF staff, assignment`,
      [staffId, input.course_id],
    );
    if (assignment.rows.length === 0) {
      throw new HttpError(
        403,
        'COURSE_ASSIGNMENT_REQUIRED',
        'An active lecturer assignment to this course is required.',
      );
    }

    // FOR SHARE keeps the hall from being edited or deactivated while its
    // values are copied into the session.
    const hall = await client.query<{
      hall_name: string;
      latitude: string;
      longitude: string;
      geofence_radius_m: number;
    }>(
      `SELECT hall_name, latitude::text, longitude::text, geofence_radius_m
         FROM campus.lecture_halls
        WHERE id = $1::bigint
          AND is_active = TRUE
        FOR SHARE`,
      [input.hall_id],
    );
    const hallRow = hall.rows[0];
    if (!hallRow) {
      throw new HttpError(
        404,
        'LECTURE_HALL_NOT_FOUND',
        'The lecture hall was not found or is not active.',
      );
    }

    const inserted = await client.query<Omit<AttendanceSession, 'hall_name'>>(
      `INSERT INTO sessions.attendance_sessions
         (course_id, staff_id, hall_id, room_lat, room_lng, geofence_radius_m,
          wifi_subnet, status)
       VALUES ($1::bigint, $2::bigint, $3::bigint, $4::numeric, $5::numeric, $6,
               NULL, 'OPEN')
       RETURNING id::text, course_id::text, staff_id::text,
                 room_lat::float8 AS room_lat, room_lng::float8 AS room_lng,
                 geofence_radius_m, wifi_subnet::text AS wifi_subnet,
                 hall_id::text AS hall_id, status`,
      [
        input.course_id,
        staffId,
        input.hall_id,
        hallRow.latitude,
        hallRow.longitude,
        hallRow.geofence_radius_m,
      ],
    );
    const insertedRow = inserted.rows[0];
    if (!insertedRow) throw new Error('Session insert returned no row.');
    const session: AttendanceSession = { ...insertedRow, hall_name: hallRow.hall_name };

    await client.query('COMMIT');
    transactionOpen = false;
    return session;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('Session transaction rollback failed.');
        throw new AggregateError(
          [error, rollbackError],
          'The session transaction failed and could not be rolled back.',
        );
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export async function getOwnedSessionState(
  staffId: string,
  sessionId: string,
): Promise<OwnedSessionState | null> {
  const result = await pool.query<OwnedSessionState>(
    `SELECT id::text, status
       FROM sessions.attendance_sessions
      WHERE id = $1::bigint
        AND staff_id = $2::bigint`,
    [sessionId, staffId],
  );
  return result.rows[0] ?? null;
}

export async function closeAttendanceSession(
  staffId: string,
  sessionId: string,
): Promise<ClosedAttendanceSession | null> {
  const result = await pool.query<ClosedAttendanceSession>(
    `WITH closed AS (
       UPDATE sessions.attendance_sessions
          SET status = 'CLOSED',
              closed_at = now()
        WHERE id = $1::bigint
          AND staff_id = $2::bigint
          AND status = 'OPEN'
        RETURNING id, status, closed_at
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, metadata_json)
       SELECT $2, 'STAFF', 'SESSION_CLOSED', 'SUCCESS',
              jsonb_build_object('session_id', closed.id::text)
         FROM closed
       RETURNING id
     )
     SELECT id::text, status, closed_at::text FROM closed`,
    [sessionId, staffId],
  );
  return result.rows[0] ?? null;
}
