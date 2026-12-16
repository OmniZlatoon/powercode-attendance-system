import { pool } from '../../../db/pool';
import { HttpError } from '../../../middleware/http-error';
import { isSubnetWithinCampusNetwork } from '../../attendance/models/campus-network.model';
import type { CampusWifiBaseline } from '../../attendance/models/campus-baseline';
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
  status: SessionStatus;
}

function isInvalidNetworkInput(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === '22P02' || error.code === '22023')
  );
}

export async function createAttendanceSession(
  staffId: string,
  input: CreateSessionInput,
  baseline: CampusWifiBaseline,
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

    let subnetAllowed: boolean;
    try {
      subnetAllowed = await isSubnetWithinCampusNetwork(
        client,
        input.wifi_subnet,
        baseline,
      );
    } catch (error) {
      if (!isInvalidNetworkInput(error)) throw error;
      throw new HttpError(400, 'INVALID_WIFI_SUBNET', 'The Wi-Fi subnet is invalid.');
    }

    if (!subnetAllowed) {
      throw new HttpError(
        422,
        'WIFI_SUBNET_OUTSIDE_CAMPUS',
        'The session Wi-Fi subnet must be contained in an approved campus network.',
      );
    }

    const inserted = await client.query<AttendanceSession>(
      `INSERT INTO sessions.attendance_sessions
         (course_id, staff_id, room_lat, room_lng, geofence_radius_m, wifi_subnet, status)
       VALUES ($1::bigint, $2::bigint, $3::numeric, $4::numeric, $5, $6::cidr, 'OPEN')
       RETURNING id::text, course_id::text, staff_id::text,
                 room_lat::float8 AS room_lat, room_lng::float8 AS room_lng,
                 geofence_radius_m, wifi_subnet::text AS wifi_subnet, status`,
      [
        input.course_id,
        staffId,
        input.room_lat,
        input.room_lng,
        input.geofence_radius_m,
        input.wifi_subnet,
      ],
    );
    const session = inserted.rows[0];
    if (!session) throw new Error('Session insert returned no row.');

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
