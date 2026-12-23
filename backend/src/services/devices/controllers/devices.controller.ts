import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { RequestHandler } from 'express';
import { pool } from '../../../db/pool';
import { HttpError } from '../../../middleware/http-error';
import {
  DeviceAttestationConfigurationError,
  DeviceAttestationInvalidError,
  pemFromPublicKeyDer,
  type VerifiedDeviceAttestation,
} from '../models/attestation-common';
import { verifyDeviceAttestation } from '../models/device-attestation';
import { parseDeviceRegistrationInput } from './device-input';

interface StudentPrincipal {
  matricule_number: string;
}

interface StaffPrincipal {
  staff_id: string;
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

export const createDeviceChallenge: RequestHandler = async (_request, response) => {
  const body = _request.body;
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
  const result = await pool.query<{ challenge_id: string; expires_at: string }>(
    `WITH expired AS (
       DELETE FROM devices.device_enrollment_challenges
        WHERE expires_at < now() - interval '1 day'
       RETURNING challenge_id
     )
     INSERT INTO devices.device_enrollment_challenges
       (challenge_id, matricule_number, challenge_hash, expires_at)
     VALUES ($1::uuid, $2, $3, now() + interval '5 minutes')
     RETURNING challenge_id::text, expires_at::text`,
    [
      challengeId,
      principal.matricule_number,
      createHash('sha256').update(challenge).digest(),
    ],
  );
  const issued = result.rows[0];
  if (!issued) throw new Error('Device enrollment challenge insert returned no row.');

  response
    .set('Cache-Control', 'no-store')
    .status(201)
    .json({
      challenge_id: issued.challenge_id,
      challenge: challenge.toString('base64url'),
      expires_at: issued.expires_at,
    });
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
    throw new HttpError(
      409,
      'DEVICE_CHALLENGE_INVALID',
      'The enrollment challenge is invalid, expired, or already used.',
    );
  }

  let verifiedAttestation: VerifiedDeviceAttestation;
  try {
    verifiedAttestation = await verifyDeviceAttestation(input);
  } catch (error) {
    if (error instanceof DeviceAttestationConfigurationError) {
      throw new HttpError(
        503,
        'DEVICE_ATTESTATION_UNAVAILABLE',
        'Device enrollment is unavailable until platform attestation verification is configured.',
      );
    }
    if (error instanceof DeviceAttestationInvalidError) {
      throw new HttpError(
        422,
        'DEVICE_ATTESTATION_INVALID',
        'The device attestation could not be verified.',
      );
    }
    throw error;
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
         (matricule_number, platform, key_id, public_key_pem, security_level,
          status, attestation_type, attestation_key_id,
          attestation_public_key_pem, attestation_evidence_sha256)
       VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6, $7, $8, $9)
       RETURNING id::text, platform, key_id, status, security_level`,
      [
        principal.matricule_number,
        input.platform,
        input.key_id,
        publicKeyPem,
        verifiedAttestation.security_level,
        input.platform === 'ANDROID'
          ? 'ANDROID_KEY_ATTESTATION'
          : 'APPLE_APP_ATTEST',
        verifiedAttestation.attestation_key_id,
        verifiedAttestation.attestation_public_key_pem,
        verifiedAttestation.evidence_sha256,
      ],
    );
    const device = inserted.rows[0];
    if (!device) throw new Error('Verified device registration returned no row.');

    await client.query(
      `INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, device_id, event_type, outcome, metadata_json)
       VALUES ($1, 'STUDENT', $2::bigint, 'DEVICE_REGISTERED', 'SUCCESS',
               jsonb_build_object('platform', $3, 'security_level', $4))`,
      [
        principal.matricule_number,
        device.id,
        device.platform,
        device.security_level,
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
        'An active device or registered attestation key already exists.',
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
    status: 'REVOKED';
    revoked_at: string;
  }>(
    `WITH revoked AS (
       UPDATE devices.biometric_devices
          SET status = 'REVOKED',
              revoked_at = COALESCE(revoked_at, now())
        WHERE id = $1::bigint
          AND status = 'ACTIVE'
        RETURNING id, status, revoked_at
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, device_id, event_type, outcome, metadata_json)
       SELECT $2, 'STAFF', id, 'DEVICE_REVOKED', 'SUCCESS', '{}'::jsonb
         FROM revoked
       RETURNING id
     )
     SELECT id::text, status, revoked_at::text FROM revoked`,
    [deviceId, principal.staff_id],
  );
  const revoked = result.rows[0];
  if (!revoked) {
    const existing = await pool.query<{ status: string }>(
      'SELECT status FROM devices.biometric_devices WHERE id = $1::bigint',
      [deviceId],
    );
    if (existing.rows.length === 0) {
      throw new HttpError(404, 'DEVICE_NOT_FOUND', 'The device was not found.');
    }
    throw new HttpError(409, 'DEVICE_NOT_ACTIVE', 'Only an active device can be revoked.');
  }

  response.status(200).json({ device: revoked });
};
