import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { RequestHandler } from 'express';
import { pool } from '../../../db/pool';
import { HttpError } from '../../../middleware/http-error';
import { pemFromPublicKeyDer } from '../models/attestation-common';
import { verifyDeviceEnrollmentProof } from '../models/device-proof';
import { parseDeviceRegistrationInput } from './device-input';

interface StudentPrincipal {
  matricule_number: string;
}

interface StaffPrincipal {
  staff_id: string;
}

async function auditEnrollmentFailure(
  matriculeNumber: string,
  platform: 'ANDROID' | 'IOS',
  reasonCode: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO audit.security_audit_logs
       (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
     VALUES ($1, 'STUDENT', 'DEVICE_ENROLLMENT_FAILED', 'FAILURE', $2,
             jsonb_build_object('platform', $3::text))`,
    [matriculeNumber, reasonCode, platform],
  );
}

function isStudentPrincipal(value: unknown): value is StudentPrincipal {
  return (
    typeof value === 'object' &&
    value !== null &&
    'matricule_number' in value &&
    typeof value.matricule_number === 'string'
  );
}

function isStaffPrincipal(value: unknown): value is StaffPrincipal {
  return (
    typeof value === 'object' &&
    value !== null &&
    'staff_id' in value &&
    typeof value.staff_id === 'string'
  );
}

function parseDeviceId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > 9_223_372_036_854_775_807n
  ) {
    throw new HttpError(400, 'INVALID_DEVICE_ID', 'The device ID is invalid.');
  }
  return value;
}

export const createDeviceChallenge: RequestHandler = async (request, response) => {
  const body = request.body;
  if (
    body !== undefined &&
    (typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 0)
  ) {
    throw new HttpError(400, 'INVALID_REQUEST_BODY', 'The request body must be empty.');
  }

  const principal = response.locals.studentPrincipal;
  if (!isStudentPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid student bearer token is required.',
    );
  }

  const challenge = randomBytes(32);
  const challengeId = randomUUID();
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;
  let issued: { challenge_id: string; expires_at: Date } | undefined;
  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const student = await client.query(
      'SELECT matricule_number FROM identity.students WHERE matricule_number = $1 FOR UPDATE',
      [principal.matricule_number],
    );
    if (student.rows.length !== 1) {
      throw new HttpError(404, 'STUDENT_NOT_FOUND', 'The student account was not found.');
    }

    const activeDevice = await client.query(
      `SELECT id
         FROM devices.biometric_devices
        WHERE matricule_number = $1
          AND status = 'ACTIVE'
        LIMIT 1`,
      [principal.matricule_number],
    );
    if (activeDevice.rows.length > 0) {
      throw new HttpError(
        409,
        'DEVICE_ALREADY_REGISTERED',
        'An active device is already registered for this student.',
      );
    }

    await client.query(
      `DELETE FROM devices.device_enrollment_challenges
        WHERE expires_at < now() - interval '1 day'`,
    );
    await client.query(
      `UPDATE devices.device_enrollment_challenges
          SET consumed_at = now()
        WHERE matricule_number = $1
          AND consumed_at IS NULL`,
      [principal.matricule_number],
    );
    const result = await client.query<{
      challenge_id: string;
      expires_at: Date;
    }>(
      `INSERT INTO devices.device_enrollment_challenges
         (challenge_id, matricule_number, challenge_hash, expires_at)
       VALUES ($1::uuid, $2, $3, now() + interval '5 minutes')
       RETURNING challenge_id::text, expires_at`,
      [
        challengeId,
        principal.matricule_number,
        createHash('sha256').update(challenge).digest(),
      ],
    );
    issued = result.rows[0];
    if (!issued) throw new Error('Device enrollment challenge insert returned no row.');
    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('Device challenge rollback failed.');
        throw new AggregateError(
          [error, rollbackError],
          'Device challenge issuance failed and could not be rolled back.',
        );
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
  if (!issued) throw new Error('Device enrollment challenge was not issued.');

  response
    .set('Cache-Control', 'no-store')
    .status(201)
    .json({
      challenge_id: issued.challenge_id,
      challenge: challenge.toString('base64url'),
      expires_at: issued.expires_at.toISOString(),
    });
};

export const getCurrentStudentDevice: RequestHandler = async (_request, response) => {
  const principal = response.locals.studentPrincipal;
  if (!isStudentPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid student bearer token is required.',
    );
  }

  const result = await pool.query<{
    id: string;
    platform: 'ANDROID' | 'IOS';
    key_id: string;
    status: 'ACTIVE';
  }>(
    `SELECT id::text, platform, key_id, status
       FROM devices.biometric_devices
      WHERE matricule_number = $1
        AND status = 'ACTIVE'
      LIMIT 1`,
    [principal.matricule_number],
  );
  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ device: result.rows[0] ?? null });
};

export const listEnrolledDevices: RequestHandler = async (_request, response) => {
  const result = await pool.query<{
    id: string;
    matricule_number: string;
    fullname: string;
    platform: 'ANDROID' | 'IOS';
    status: 'ACTIVE' | 'INVALIDATED' | 'REVOKED' | 'UNSUPPORTED';
    created_at: Date;
    revoked_at: Date | null;
  }>(
    `SELECT device.id::text,
            device.matricule_number,
            student.fullname,
            device.platform,
            device.status,
            device.created_at,
            device.revoked_at
       FROM devices.biometric_devices AS device
       JOIN identity.students AS student
         ON student.matricule_number = device.matricule_number
      ORDER BY CASE WHEN device.status = 'ACTIVE' THEN 0 ELSE 1 END,
               device.created_at DESC,
               device.id DESC`,
  );

  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ devices: result.rows });
};

export const registerDevice: RequestHandler = async (request, response) => {
  const principal = response.locals.studentPrincipal;
  if (!isStudentPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid student bearer token is required.',
    );
  }

  const input = parseDeviceRegistrationInput(request.body);
  if (!verifyDeviceEnrollmentProof(input)) {
    await auditEnrollmentFailure(
      principal.matricule_number,
      input.platform,
      'INVALID_PROOF',
    );
    throw new HttpError(
      422,
      'DEVICE_PROOF_INVALID',
      'The enrollment proof could not be verified.',
    );
  }

  const existingDevice = await pool.query<{
    id: string;
    platform: 'ANDROID' | 'IOS';
    key_id: string;
    status: 'ACTIVE';
    security_level: string;
  }>(
    `SELECT id::text, platform, key_id, status, security_level
       FROM devices.biometric_devices
      WHERE matricule_number = $1
        AND key_id = $2
        AND platform = $3
        AND status = 'ACTIVE'
      LIMIT 1`,
    [principal.matricule_number, input.key_id, input.platform],
  );
  const registeredDevice = existingDevice.rows[0];
  if (registeredDevice) {
    response
      .set('Cache-Control', 'no-store')
      .status(200)
      .json({ device: registeredDevice });
    return;
  }

  const challenge = Buffer.from(input.challenge, 'base64url');
  const challengeHash = createHash('sha256').update(challenge).digest();
  const pendingChallenge = await pool.query<{
    challenge_hash: Buffer;
  }>(
    `SELECT challenge_hash
       FROM devices.device_enrollment_challenges
      WHERE challenge_id = $1::uuid
        AND matricule_number = $2
        AND expires_at > now()
        AND consumed_at IS NULL`,
    [input.challenge_id, principal.matricule_number],
  );
  const storedHash = pendingChallenge.rows[0]?.challenge_hash;
  if (
    !storedHash ||
    storedHash.length !== challengeHash.length ||
    !timingSafeEqual(storedHash, challengeHash)
  ) {
    await auditEnrollmentFailure(
      principal.matricule_number,
      input.platform,
      'INVALID_CHALLENGE',
    );
    throw new HttpError(
      409,
      'DEVICE_CHALLENGE_INVALID',
      'The enrollment challenge is invalid, expired, or already used.',
    );
  }

  const publicKeyPem = pemFromPublicKeyDer(
    Buffer.from(input.public_key, 'base64'),
  );
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const student = await client.query(
      'SELECT matricule_number FROM identity.students WHERE matricule_number = $1 FOR UPDATE',
      [principal.matricule_number],
    );
    if (student.rows.length !== 1) {
      throw new HttpError(404, 'STUDENT_NOT_FOUND', 'The student account was not found.');
    }

    const activeDevice = await client.query(
      `SELECT id
         FROM devices.biometric_devices
        WHERE matricule_number = $1
          AND status = 'ACTIVE'
        LIMIT 1`,
      [principal.matricule_number],
    );
    if (activeDevice.rows.length > 0) {
      throw new HttpError(
        409,
        'DEVICE_ALREADY_REGISTERED',
        'An active device is already registered for this student.',
      );
    }

    const consumedChallenge = await client.query(
      `UPDATE devices.device_enrollment_challenges
          SET consumed_at = now()
        WHERE challenge_id = $1::uuid
          AND matricule_number = $2
          AND challenge_hash = $3
          AND expires_at > now()
          AND consumed_at IS NULL
        RETURNING challenge_id`,
      [input.challenge_id, principal.matricule_number, challengeHash],
    );
    if (consumedChallenge.rows.length !== 1) {
      throw new HttpError(
        409,
        'DEVICE_CHALLENGE_INVALID',
        'The enrollment challenge is invalid, expired, or already used.',
      );
    }

    const inserted = await client.query<{
      id: string;
      platform: 'ANDROID' | 'IOS';
      key_id: string;
      status: 'ACTIVE';
      security_level: string;
    }>(
      `INSERT INTO devices.biometric_devices
         (matricule_number, platform, key_id, public_key_pem, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')
       RETURNING id::text, platform, key_id, status, security_level`,
      [
        principal.matricule_number,
        input.platform,
        input.key_id,
        publicKeyPem,
      ],
    );
    const device = inserted.rows[0];
    if (!device) throw new Error('Verified device registration returned no row.');

    await client.query(
      `INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, device_id, event_type, outcome, metadata_json)
       VALUES ($1, 'STUDENT', $2::bigint, 'DEVICE_REGISTERED', 'SUCCESS',
               jsonb_build_object('platform', $3::text, 'enrollment_method', 'BIOMETRIC_CHALLENGE_SIGNATURE'))`,
      [
        principal.matricule_number,
        device.id,
        device.platform,
      ],
    );

    await client.query('COMMIT');
    transactionOpen = false;
    response
      .set('Cache-Control', 'no-store')
      .status(201)
      .json({ device });
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('Device registration rollback failed.');
        throw new AggregateError(
          [error, rollbackError],
          'Device registration failed and could not be rolled back.',
        );
      }
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      throw new HttpError(
        409,
        'DEVICE_REGISTRATION_CONFLICT',
        'An active device or device key is already registered.',
      );
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};

export const revokeDevice: RequestHandler = async (request, response) => {
  const principal = response.locals.staffPrincipal;
  if (!isStaffPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid staff bearer token is required.',
    );
  }

  const deviceId = parseDeviceId(request.params.id);
  const result = await pool.query<{
    id: string;
    deleted: boolean;
    invalidated_attendance_challenges: number;
  }>(
    `WITH invalidated_challenges AS (
       UPDATE attendance.authentication_challenges
          SET consumed_at = now()
        WHERE device_id = $1::bigint
          AND consumed_at IS NULL
        RETURNING id
     ),
     deleted AS (
       DELETE FROM devices.biometric_devices
        WHERE id = $1::bigint
        RETURNING id, matricule_number, platform, status
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, device_id, event_type, outcome, metadata_json)
       SELECT $2, 'STAFF', id, 'DEVICE_REVOKED', 'SUCCESS',
              jsonb_build_object(
                'student_matricule_number', matricule_number,
                'platform', platform,
                'previous_status', status,
               'binding_deleted', TRUE,
               'invalidated_attendance_challenges',
               (SELECT count(*)::integer FROM invalidated_challenges)
              )
         FROM deleted
       RETURNING id
     )
     SELECT deleted.id::text,
           TRUE AS deleted,
           (SELECT count(*)::integer FROM invalidated_challenges)
             AS invalidated_attendance_challenges
       FROM deleted
       JOIN audit_event ON TRUE`,
    [deviceId, principal.staff_id],
  );
  const deleted = result.rows[0];
  if (!deleted) {
    throw new HttpError(404, 'DEVICE_NOT_FOUND', 'The device was not found.');
  }

  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ device: deleted });
};
