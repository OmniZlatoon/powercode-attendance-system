import { createHash, generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const studentToken = () => createStudentAccessToken('LMUI-26-0001').token;
const adminToken = () =>
  createStaffAccessToken({ staff_id: '10', role: 'ADMIN' }).token;
const publicKeyRegistration = () => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' });
  return {
    key_id: createHash('sha256').update(publicKey).digest('hex'),
    public_key: publicKey.toString('base64'),
  };
};

beforeEach(() => {
  queryMock.mockReset();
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
    queryMock.mockResolvedValueOnce({
      rows: [{ challenge_id: challengeId, expires_at: '2026-01-01T00:05:00.000Z' }],
    } as never);

    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({});

    expect(response.status).toBe(201);
    expect(response.body.challenge_id).toBe(challengeId);
    const challenge = Buffer.from(response.body.challenge, 'base64url');
    expect(challenge).toHaveLength(32);
    expect(response.body).not.toHaveProperty('nonce_bytes');

    const [sql, parameters] = queryMock.mock.calls[0];
    expect(String(sql)).toContain('devices.device_enrollment_challenges');
    expect(parameters[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(parameters[1]).toBe('LMUI-26-0001');
    expect(parameters[2]).toEqual(createHash('sha256').update(challenge).digest());
  });

  it('fails closed on valid registration input until platform attestation verification is configured', async () => {
    const publicKey = publicKeyRegistration();
    const challenge = 'A'.repeat(43);
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          challenge_hash: createHash('sha256')
            .update(Buffer.from(challenge, 'base64url'))
            .digest(),
        },
      ],
    } as never);
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({
        challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        challenge,
        platform: 'ANDROID',
        key_id: publicKey.key_id,
        public_key_format: 'SPKI_DER_BASE64',
        public_key: publicKey.public_key,
        attestation_object: 'YWJj',
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DEVICE_ATTESTATION_UNAVAILABLE');
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(response.body)).not.toContain('YWJj');
  });

  it('rejects invalid registration data before reaching the attestation gate', async () => {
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

  it('revokes an active device and writes an audit event atomically', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: '12',
          status: 'REVOKED',
          revoked_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    } as never);

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${adminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.device).toMatchObject({ id: '12', status: 'REVOKED' });
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(String(queryMock.mock.calls[0][0])).toContain('DEVICE_REVOKED');
    expect(queryMock.mock.calls[0][1]).toEqual(['12', '10']);
  });

  it('returns 404 for an unknown device route', async () => {
    const response = await request(app).get('/api/biometric/devices');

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
