import type { Pool } from 'pg';
import { pool } from '../../../db/pool';
import type { AttendanceStatus, SyncMode } from './attendance.model';

export interface StudentAttendanceHistoryItem {
  id: string;
  session_id: string;
  sync_mode: SyncMode;
  status: AttendanceStatus;
  signature_verified: boolean;
  gps_verified: boolean | null;
  wifi_verified: boolean | null;
  scanned_at: string | null;
  recorded_at: string;
  course_name: string;
  course_code: string;
  /** The session's lecture hall; null for sessions opened before halls. */
  hall_name: string | null;
  /** The approved campus network that verified the scan, if one did. */
  wifi_network: string | null;
}

interface HistoryRow extends Omit<StudentAttendanceHistoryItem, 'scanned_at' | 'recorded_at'> {
  scanned_at: Date | string | null;
  recorded_at: Date | string;
}

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Lists only the given student's attendance records, newest first (FR-21).
 * Raw GPS fixes, Wi-Fi identifiers, device ids, and audit metadata are never
 * selected, so they cannot leak into the response. The hall name and the
 * approved network name describe where the scan was made without
 * coordinates.
 */
export async function listStudentAttendanceHistory(
  matriculeNumber: string,
  limit: number,
  offset: number,
  db: Pick<Pool, 'query'> = pool,
): Promise<{ items: StudentAttendanceHistoryItem[]; has_more: boolean }> {
  const result = await db.query<HistoryRow>(
    `SELECT record.id::text AS id,
            record.session_id::text AS session_id,
            record.sync_mode,
            record.status,
            record.signature_verified,
            record.gps_verified,
            record.wifi_verified,
            record.scanned_at,
            record.recorded_at,
            course.course_name,
            course.course_code,
            hall.hall_name,
            record.verified_wifi_ssid AS wifi_network
       FROM attendance.attendance_records AS record
       JOIN sessions.attendance_sessions AS session
         ON session.id = record.session_id
       JOIN academic.courses AS course
         ON course.course_id = session.course_id
       LEFT JOIN campus.lecture_halls AS hall
         ON hall.id = session.hall_id
      WHERE record.matricule_number = $1
      ORDER BY record.recorded_at DESC, record.id DESC
      LIMIT $2 OFFSET $3`,
    [matriculeNumber, limit + 1, offset],
  );
  return {
    items: result.rows.slice(0, limit).map((row) => ({
      id: row.id,
      session_id: row.session_id,
      sync_mode: row.sync_mode,
      status: row.status,
      signature_verified: row.signature_verified,
      gps_verified: row.gps_verified,
      wifi_verified: row.wifi_verified,
      scanned_at: iso(row.scanned_at),
      recorded_at: iso(row.recorded_at) as string,
      course_name: row.course_name,
      course_code: row.course_code,
      hall_name: row.hall_name ?? null,
      wifi_network: row.wifi_network ?? null,
    })),
    has_more: result.rows.length > limit,
  };
}
