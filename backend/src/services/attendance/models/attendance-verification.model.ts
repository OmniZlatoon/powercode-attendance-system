import { createPublicKey, randomBytes, verify } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../../db/pool';
import { HttpError } from '../../../middleware/http-error';
import type { VerifiedQrToken } from '../../sessions/models/qr-signing';
import type { OnlineVerificationInput } from '../controllers/attendance-input';
import type { AttendanceStatus, SyncMode } from './attendance.model';
import {
  getCampusCidrs,
  loadCampusWifiBaseline,
  type CampusWifiBaseline,
} from './campus-baseline';
import { normalizeSourceIp } from './campus-network.model';
import {
  combinePresenceSignals,
  evaluateGpsPresence,
  evaluateWifiPresence,
} from './presence-evaluator';

/** Online nonces must expire in under 60 seconds (NFR-03). */
export const ONLINE_CHALLENGE_TTL_SECONDS = 45;

export interface IssuedAttendanceChallenge {
  challenge_id: string;
  nonce: string;
  expires_at: string;
}

export interface AttendanceResultRecord {
  id: string;
  session_id: string;
  sync_mode: SyncMode;
  status: AttendanceStatus;
  signature_verified: boolean;
  gps_verified: boolean | null;
  wifi_verified: boolean | null;
  scanned_at: string | null;
  recorded_at: string;
}

type Queryable = Pick<PoolClient, 'query'>;

/**
 * A failure that must still commit, so that challenge consumption and the
 * security audit event persist even though the request is rejected.
 */
class CommittedFailure {
  constructor(readonly error: HttpError) {}
}

async function withTransaction<T>(
  work: (client: PoolClient) => Promise<T | CommittedFailure>,
): Promise<T> {
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await work(client);
    await client.query('COMMIT');
    transactionOpen = false;
    if (result instanceof CommittedFailure) throw result.error;
    return result;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('Attendance transaction rollback failed.');
        throw new AggregateError(
          [error, rollbackError],
          'The attendance transaction failed and could not be rolled back.',
        );
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export async function auditAttendanceEvent(
  db: Queryable,
  event: {
    matriculeNumber: string;
    deviceId?: string | null;
    eventType: 'ATTENDANCE_CHALLENGE' | 'ATTENDANCE_VERIFY';
    outcome: 'SUCCESS' | 'FAILURE';
    reasonCode: string;
    metadata: Record<string, string>;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO audit.security_audit_logs
       (actor_id, actor_type, device_id, event_type, outcome, reason_code, metadata_json)
     VALUES ($1, 'STUDENT', $2::bigint, $3, $4, $5, $6::jsonb)`,
    [
      event.matriculeNumber,
      event.deviceId ?? null,
      event.eventType,
      event.outcome,
      event.reasonCode,
      JSON.stringify(event.metadata),
    ],
  );
}

function iso(value: Date | string | null): string | null {
  if (value === null) return null;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

/**
 * Issues a single-use 32-byte nonce for a student who scanned a valid QR
 * token (FR-13). A retry with the same QR token replaces an unconsumed nonce
 * so a lost response does not lock the student out; a consumed token cannot
 * be reused by the same student.
 */
export async function createOnlineAttendanceChallenge(
  matriculeNumber: string,
  qrToken: VerifiedQrToken,
): Promise<IssuedAttendanceChallenge> {
  const nonce = randomBytes(32);
  const failure = (status: number, code: string, message: string, reason?: string) => ({
    error: new HttpError(status, code, message),
    reason,
  });

  type Outcome =
    | { issued: IssuedAttendanceChallenge }
    | { error: HttpError; reason?: string; deviceId?: string };

  const outcome = await withTransaction<Outcome>(async (client) => {
    const session = await client.query<{ status: string }>(
      `SELECT status
         FROM sessions.attendance_sessions
        WHERE id = $1::bigint
        FOR SHARE`,
      [qrToken.session_id],
    );
    if (!session.rows[0]) {
      return failure(404, 'SESSION_NOT_FOUND', 'The attendance session was not found.');
    }
    if (session.rows[0].status !== 'OPEN') {
      return failure(409, 'SESSION_NOT_OPEN', 'This attendance session is closed.');
    }

    const device = await client.query<{ id: string }>(
      `SELECT id::text
         FROM devices.biometric_devices
        WHERE matricule_number = $1
          AND status = 'ACTIVE'
        FOR SHARE`,
      [matriculeNumber],
    );
    const deviceId = device.rows[0]?.id;
    if (!deviceId) {
      return failure(
        403,
        'ACTIVE_DEVICE_REQUIRED',
        'Enroll this phone before checking in.',
        'DEVICE_NOT_ACTIVE',
      );
    }

    const recorded = await client.query(
      `SELECT 1
         FROM attendance.attendance_records
        WHERE matricule_number = $1
          AND session_id = $2::bigint`,
      [matriculeNumber, qrToken.session_id],
    );
    if (recorded.rows.length > 0) {
      return failure(
        409,
        'ATTENDANCE_ALREADY_RECORDED',
        'Your attendance for this session is already recorded.',
      );
    }

    const issued = await client.query<{ id: string; expires_at: Date | string }>(
      `INSERT INTO attendance.authentication_challenges AS challenge
         (matricule_number, device_id, session_id, nonce_bytes, qr_token_id,
          issued_at, expires_at)
       VALUES ($1, $2::bigint, $3::bigint, $4, $5, now(),
               now() + make_interval(secs => $6))
       ON CONFLICT (matricule_number, qr_token_id) WHERE qr_token_id IS NOT NULL
       DO UPDATE SET nonce_bytes = EXCLUDED.nonce_bytes,
                     device_id = EXCLUDED.device_id,
                     issued_at = EXCLUDED.issued_at,
                     expires_at = EXCLUDED.expires_at
        WHERE challenge.consumed_at IS NULL
          AND challenge.nonce_bytes IS NOT NULL
          AND challenge.session_id = EXCLUDED.session_id
       RETURNING id::text, expires_at`,
      [
        matriculeNumber,
        deviceId,
        qrToken.session_id,
        nonce,
        qrToken.token_id,
        ONLINE_CHALLENGE_TTL_SECONDS,
      ],
    );
    const row = issued.rows[0];
    if (!row) {
      return {
        ...failure(
          409,
          'QR_TOKEN_ALREADY_USED',
          'This QR code was already used. Scan the current code on the screen.',
          'QR_REPLAY',
        ),
        deviceId,
      };
    }

    return {
      issued: {
        challenge_id: row.id,
        nonce: nonce.toString('base64url'),
        expires_at: iso(row.expires_at) as string,
      },
    };
  });

  if ('issued' in outcome) return outcome.issued;
  if (outcome.reason) {
    await auditAttendanceEvent(pool, {
      matriculeNumber,
      deviceId: outcome.deviceId,
      eventType: 'ATTENDANCE_CHALLENGE',
      outcome: 'FAILURE',
      reasonCode: outcome.reason,
      metadata: { session_id: qrToken.session_id },
    });
  }
  throw outcome.error;
}

async function isSourceInNetwork(
  client: Queryable,
  sourceIp: string | undefined,
  sessionSubnet: string | null,
  baseline: CampusWifiBaseline,
): Promise<boolean> {
  const normalizedIp = normalizeSourceIp(sourceIp);
  if (!normalizedIp) return false;
  // Sessions opened before lecture halls carry their own subnet; hall-based
  // sessions use the address ranges of the hall's approved networks.
  const networks = sessionSubnet ? [sessionSubnet] : getCampusCidrs(baseline);
  if (networks.length === 0) return false;
  const result = await client.query<{ allowed: boolean }>(
    'SELECT $1::inet <<= ANY($2::cidr[]) AS allowed',
    [normalizedIp, networks],
  );
  return result.rows[0]?.allowed === true;
}

function verifyNonceSignature(publicKeyPem: string, nonce: Buffer, signature: string): boolean {
  try {
    return verify(
      'sha256',
      nonce,
      createPublicKey(publicKeyPem),
      Buffer.from(signature, 'base64'),
    );
  } catch {
    return false;
  }
}

/**
 * Verifies an ONLINE_REALTIME check-in (FR-14, FR-19, FR-20). The challenge is
 * consumed, the signature is checked against the active device key, presence
 * is evaluated, and the attendance row and audit event are written in one
 * transaction. Rejections that consume the challenge are committed and
 * audited before the error is returned.
 */
export async function verifyOnlineAttendance(
  matriculeNumber: string,
  input: OnlineVerificationInput,
  sourceIp: string | undefined,
): Promise<AttendanceResultRecord> {
  return withTransaction<AttendanceResultRecord>(async (client) => {
    const metadata = { challenge_id: input.challenge_id };
    const reject = async (
      status: number,
      code: string,
      message: string,
      reasonCode: string,
      deviceId?: string | null,
      sessionId?: string,
    ) => {
      await auditAttendanceEvent(client, {
        matriculeNumber,
        deviceId,
        eventType: 'ATTENDANCE_VERIFY',
        outcome: 'FAILURE',
        reasonCode,
        metadata: sessionId ? { ...metadata, session_id: sessionId } : metadata,
      });
      return new CommittedFailure(new HttpError(status, code, message));
    };

    const found = await client.query<{
      session_id: string;
      device_id: string | null;
      nonce_bytes: Buffer;
      consumed: boolean;
      expired: boolean;
    }>(
      `SELECT session_id::text, device_id::text, nonce_bytes,
              consumed_at IS NOT NULL AS consumed,
              expires_at <= now() AS expired
         FROM attendance.authentication_challenges
        WHERE id = $1::bigint
          AND matricule_number = $2
          AND nonce_bytes IS NOT NULL
        FOR UPDATE`,
      [input.challenge_id, matriculeNumber],
    );
    const challenge = found.rows[0];
    if (!challenge) {
      return reject(
        404,
        'CHALLENGE_NOT_FOUND',
        'The check-in challenge was not found. Scan the QR code again.',
        'CHALLENGE_NOT_FOUND',
      );
    }
    const { session_id: sessionId, device_id: deviceId } = challenge;
    if (challenge.consumed) {
      return reject(
        409,
        'CHALLENGE_ALREADY_USED',
        'This check-in challenge was already used.',
        'CHALLENGE_REPLAY',
        deviceId,
        sessionId,
      );
    }
    if (challenge.expired) {
      return reject(
        409,
        'CHALLENGE_EXPIRED',
        'The check-in challenge expired. Scan the QR code again.',
        'CHALLENGE_EXPIRED',
        deviceId,
        sessionId,
      );
    }

    await client.query(
      `UPDATE attendance.authentication_challenges
          SET consumed_at = now()
        WHERE id = $1::bigint`,
      [input.challenge_id],
    );

    const device = deviceId
      ? await client.query<{ public_key_pem: string }>(
          `SELECT public_key_pem
             FROM devices.biometric_devices
            WHERE id = $1::bigint
              AND matricule_number = $2
              AND status = 'ACTIVE'
            FOR SHARE`,
          [deviceId, matriculeNumber],
        )
      : { rows: [] };
    const publicKeyPem = device.rows[0]?.public_key_pem;
    if (!publicKeyPem) {
      return reject(
        403,
        'ACTIVE_DEVICE_REQUIRED',
        'This phone is no longer the active enrolled device.',
        'DEVICE_NOT_ACTIVE',
        deviceId,
        sessionId,
      );
    }

    const sessionResult = await client.query<{
      status: string;
      room_lat: number;
      room_lng: number;
      geofence_radius_m: number;
      wifi_subnet: string | null;
      hall_id: string | null;
    }>(
      `SELECT status, room_lat::float8 AS room_lat, room_lng::float8 AS room_lng,
              geofence_radius_m, wifi_subnet::text AS wifi_subnet,
              hall_id::text AS hall_id
         FROM sessions.attendance_sessions
        WHERE id = $1::bigint
        FOR SHARE`,
      [sessionId],
    );
    const session = sessionResult.rows[0];
    if (!session || session.status !== 'OPEN') {
      return reject(
        409,
        'SESSION_NOT_OPEN',
        'This attendance session is closed.',
        'SESSION_NOT_OPEN',
        deviceId,
        sessionId,
      );
    }

    if (!verifyNonceSignature(publicKeyPem, challenge.nonce_bytes, input.signature)) {
      return reject(
        401,
        'INVALID_ATTENDANCE_SIGNATURE',
        'The check-in signature could not be verified.',
        'INVALID_SIGNATURE',
        deviceId,
        sessionId,
      );
    }

    const gps = evaluateGpsPresence(input.gps, {
      latitude: session.room_lat,
      longitude: session.room_lng,
      radiusM: session.geofence_radius_m,
    });
    // The hall's current network list is used, so a replaced access point is
    // recognised immediately. Sessions without a hall use every network.
    const baseline = await loadCampusWifiBaseline(client, session.hall_id);
    const wifi =
      input.wifi === null
        ? 'REVIEW_REQUIRED'
        : evaluateWifiPresence({
            serverIpInCampus: await isSourceInNetwork(
              client,
              sourceIp,
              session.wifi_subnet,
              baseline,
            ),
            connected: input.wifi.connected,
            observedSsid: input.wifi.ssid ?? undefined,
            observedBssid: input.wifi.bssid ?? undefined,
            baseline,
          });
    const decision = combinePresenceSignals(gps, wifi);

    const inserted = await client.query<{
      id: string;
      session_id: string;
      sync_mode: SyncMode;
      status: AttendanceStatus;
      signature_verified: boolean;
      gps_verified: boolean | null;
      wifi_verified: boolean | null;
      scanned_at: Date | string | null;
      recorded_at: Date | string;
    }>(
      `INSERT INTO attendance.attendance_records
         (matricule_number, session_id, device_id, challenge_id, sync_mode,
          signature_verified, gps_verified, wifi_verified, status, scanned_at,
          verified_wifi_ssid)
       SELECT $1, $2::bigint, $3::bigint, challenge.id, 'ONLINE_REALTIME',
              TRUE, $5, $6, $7, challenge.issued_at, $8
         FROM attendance.authentication_challenges AS challenge
        WHERE challenge.id = $4::bigint
       ON CONFLICT ON CONSTRAINT one_record_per_student_session DO NOTHING
       RETURNING id::text, session_id::text, sync_mode, status, signature_verified,
                 gps_verified, wifi_verified, scanned_at, recorded_at`,
      [
        matriculeNumber,
        sessionId,
        deviceId,
        input.challenge_id,
        decision.gps_verified,
        decision.wifi_verified,
        decision.status,
        // Only the approved network's name, and only when it verified the
        // scan: it equals a configured SSID, never an unverified report.
        decision.wifi_verified === true && input.wifi ? input.wifi.ssid : null,
      ],
    );
    const record = inserted.rows[0];
    if (!record) {
      return reject(
        409,
        'ATTENDANCE_ALREADY_RECORDED',
        'Your attendance for this session is already recorded.',
        'DUPLICATE_ATTENDANCE',
        deviceId,
        sessionId,
      );
    }

    await auditAttendanceEvent(client, {
      matriculeNumber,
      deviceId,
      eventType: 'ATTENDANCE_VERIFY',
      outcome: 'SUCCESS',
      reasonCode: decision.status,
      metadata: {
        ...metadata,
        session_id: sessionId,
        attendance_id: record.id,
        sync_mode: 'ONLINE_REALTIME',
      },
    });

    return {
      id: record.id,
      session_id: record.session_id,
      sync_mode: record.sync_mode,
      status: record.status,
      signature_verified: record.signature_verified,
      gps_verified: record.gps_verified,
      wifi_verified: record.wifi_verified,
      scanned_at: iso(record.scanned_at),
      recorded_at: iso(record.recorded_at) as string,
    };
  });
}
