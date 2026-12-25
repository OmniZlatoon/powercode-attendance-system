import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../../identity/models/access-token';
import { deviceEnrollmentTranscript } from '../models/device-proof';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const studentToken = () => createStudentAccessToken('LMUI-26-0001').token;
const adminToken = () =>
  createStaffAccessToken({ staff_id: '10', role: 'ADMIN' }).token;
const superAdminToken = () =>
  createStaffAccessToken({ staff_id: '1', role: 'SUPER_ADMIN' }).token;
const publicKeyRegistration = (challengeId = 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56') => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' });
  const challenge = 'A'.repeat(43);
  const keyId = createHash('sha256').update(publicKey).digest('hex');
  const proofSignature = sign(
    'sha256',
    deviceEnrollmentTranscript({
      challenge_id: challengeId,
      challenge,
      key_id: keyId,
    }),
    pair.privateKey,
  ).toString('base64');
  return {
    challenge_id: challengeId,
    challenge,
    platform: 'ANDROID',
    key_id: keyId,
    public_key_format: 'SPKI_DER_BASE64',
    public_key: publicKey.toString('base64'),
    proof_signature: proofSignature,
  };
};

function mockChallengeIssuance(activeDevices: Record<string, unknown>[] = []) {
  const clientQuery = vi.fn(async (sql: string, _parameters?: unknown[]) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [] };
    }
    if (sql.includes('SELECT matricule_number FROM identity.students')) {
      return { rows: [{ matricule_number: 'LMUI-26-0001' }] };
    }
    if (sql.includes('FROM devices.biometric_devices')) {
      return { rows: activeDevices };
    }
    if (sql.includes('DELETE FROM devices.device_enrollment_challenges')) {
      return { rows: [] };
    }
    if (sql.includes('UPDATE devices.device_enrollment_challenges')) {
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO devices.device_enrollment_challenges')) {
      return {
        rows: [
          {
            challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
            expires_at: new Date('2026-01-01T00:05:00.000Z'),
          },
        ],
      };
    }
    throw new Error(`Unexpected challenge query: ${sql}`);
  });
  const release = vi.fn();
  connectMock.mockResolvedValueOnce({ query: clientQuery, release } as never);
  return { clientQuery, release };
}

beforeEach(() => {
  queryMock.mockReset();
  connectMock.mockReset();
  vi.stubEnv('JWT_SECRET', 'devices-test-secret-with-at-least-thirty-two-characters');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('device API routes', () => {
  it('requires a student token before issuing an enrollment challenge', async () => {
    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('issues a 32-byte challenge bound to the authenticated student and stores only its hash', async () => {
    const challengeId = 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56';
    const { clientQuery, release } = mockChallengeIssuance();

    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({});

    expect(response.status).toBe(201);
    expect(response.body.challenge_id).toBe(challengeId);
    expect(response.body.expires_at).toBe('2026-01-01T00:05:00.000Z');
    const challenge = Buffer.from(response.body.challenge, 'base64url');
    expect(challenge).toHaveLength(32);
    expect(response.body).not.toHaveProperty('nonce_bytes');

    const insertCall = clientQuery.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO devices.device_enrollment_challenges'),
    );
    expect(insertCall).toBeDefined();
    const [sql, parameters] = insertCall!;
    expect(String(sql)).toContain('devices.device_enrollment_challenges');
    expect(parameters?.[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(parameters?.[1]).toBe('LMUI-26-0001');
    expect(parameters?.[2]).toEqual(
      createHash('sha256').update(challenge).digest(),
    );
    expect(clientQuery.mock.calls.map(([statement]) => statement)).toEqual([
      'BEGIN',
      expect.stringContaining('FROM identity.students'),
      expect.stringContaining('FROM devices.biometric_devices'),
      expect.stringContaining('DELETE FROM devices.device_enrollment_challenges'),
      expect.stringContaining('UPDATE devices.device_enrollment_challenges'),
      expect.stringContaining('INSERT INTO devices.device_enrollment_challenges'),
      'COMMIT',
    ]);
    expect(release).toHaveBeenCalledOnce();
  });

  it('returns only the authenticated student active device or null', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);
    const response = await request(app)
      .get('/api/biometric/devices/me')
      .set('authorization', `Bearer ${studentToken()}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ device: null });
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'WHERE matricule_number = $1',
    );
    expect(queryMock.mock.calls[0][1]).toEqual(['LMUI-26-0001']);
  });

  it('lists enrolled devices for super admins without exposing key material', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: '31',
          matricule_number: 'LMUI-26-0001',
          fullname: 'Test Student',
          platform: 'ANDROID',
          status: 'ACTIVE',
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          revoked_at: null,
        },
      ],
    } as never);

    const response = await request(app)
      .get('/api/biometric/devices')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.devices).toEqual([
      {
        id: '31',
        matricule_number: 'LMUI-26-0001',
        fullname: 'Test Student',
        platform: 'ANDROID',
        status: 'ACTIVE',
        created_at: '2026-01-01T00:00:00.000Z',
        revoked_at: null,
      },
    ]);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'JOIN identity.students',
    );
    expect(JSON.stringify(response.body)).not.toContain('public_key');
    expect(JSON.stringify(response.body)).not.toContain('key_id');
  });

  it('returns the existing active device for a repeated registration of the same key', async () => {
    const publicKey = publicKeyRegistration();
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: '31',
          platform: 'ANDROID',
          key_id: publicKey.key_id,
          status: 'ACTIVE',
          security_level: 'TEE',
        },
      ],
    } as never);

    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({
        challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        platform: 'ANDROID',
        key_id: publicKey.key_id,
        public_key_format: 'SPKI_DER_BASE64',
        public_key: publicKey.public_key,
        challenge: publicKey.challenge,
        proof_signature: publicKey.proof_signature,
      });

    expect(response.status).toBe(200);
    expect(response.body.device).toMatchObject({
      id: '31',
      platform: 'ANDROID',
      key_id: publicKey.key_id,
      status: 'ACTIVE',
    });
    expect(queryMock).toHaveBeenCalledOnce();
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'AND key_id = $2',
    );
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('does not issue a challenge to a student with an active device', async () => {
    const { clientQuery } = mockChallengeIssuance([{ id: '31' }]);

    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_ALREADY_REGISTERED');
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO devices.device_enrollment_challenges'),
      ),
    ).toBe(false);
  });

  it('rejects legacy attestation fields instead of accepting them as enrollment proof', async () => {
    const publicKey = publicKeyRegistration();
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({
        challenge_id: publicKey.challenge_id,
        challenge: publicKey.challenge,
        platform: 'ANDROID',
        key_id: publicKey.key_id,
        public_key_format: 'SPKI_DER_BASE64',
        public_key: publicKey.public_key,
        proof_signature: publicKey.proof_signature,
        attestation_object: 'YWJj',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_DEVICE_REGISTRATION');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('rejects a malformed enrollment proof signature', async () => {
    const body = publicKeyRegistration();
    body.proof_signature = Buffer.alloc(70, 0).toString('base64');
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(body);

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('DEVICE_PROOF_INVALID');
    expect(queryMock).toHaveBeenCalledOnce();
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'DEVICE_ENROLLMENT_FAILED',
    );
    expect(JSON.stringify(response.body)).not.toContain('YWJj');
  });

  it('rejects invalid registration data before proof verification', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ platform: 'ANDROID', public_key: 'private-detail' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_DEVICE_REGISTRATION');
    expect(queryMock).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain('private-detail');
  });

  it('requires an administrator before revoking a device', async () => {
    const response = await request(app).delete('/api/biometric/devices/12');

    expect(response.status).toBe(401);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('deletes a device binding and writes an audit event atomically', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: '12',
          deleted: true,
          invalidated_attendance_challenges: 2,
        },
      ],
    } as never);

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${adminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.device).toEqual({
      id: '12',
      deleted: true,
      invalidated_attendance_challenges: 2,
    });
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(String(queryMock.mock.calls[0][0])).toContain('DEVICE_REVOKED');
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'DELETE FROM devices.biometric_devices',
    );
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'UPDATE attendance.authentication_challenges',
    );
    expect(String(queryMock.mock.calls[0][0])).toContain('binding_deleted');
    expect(String(queryMock.mock.calls[0][0])).not.toContain(
      "AND status = 'ACTIVE'",
    );
    expect(queryMock.mock.calls[0][1]).toEqual(['12', '10']);
  });

  it('returns 404 for an unknown device route', async () => {
    const response = await request(app).get('/api/biometric/devices/unknown');

    expect(response.status).toBe(404);
  });

  it('handles malformed JSON without exposing device-key details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('content-type', 'application/json')
      .send('{"public_key_pem":"private-detail"');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-detail');
  });
});
