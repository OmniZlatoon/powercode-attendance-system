import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStudentAccessToken } from '../../identity/models/access-token';
import { deviceEnrollmentTranscript } from '../models/device-proof';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const studentToken = () => createStudentAccessToken('LMUI-26-0001').token;
const challengeId = 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56';

function registrationBody() {
  const challenge = randomBytes(32).toString('base64url');
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' });
  const keyId = createHash('sha256').update(publicKey).digest('hex');
  const body = {
    challenge_id: challengeId,
    challenge,
    platform: 'ANDROID',
    key_id: keyId,
    public_key_format: 'SPKI_DER_BASE64',
    public_key: publicKey.toString('base64'),
  } as const;
  return {
    ...body,
    proof_signature: sign(
      'sha256',
      deviceEnrollmentTranscript(body),
      pair.privateKey,
    ).toString('base64'),
  };
}

function mockChallengeLookup(challenge: string) {
  queryMock.mockResolvedValueOnce({ rows: [] } as never);
  queryMock.mockResolvedValueOnce({
    rows: [
      {
        challenge_hash: createHash('sha256')
          .update(Buffer.from(challenge, 'base64url'))
          .digest(),
      },
    ],
  } as never);
}

function mockTransaction(query: ReturnType<typeof vi.fn>) {
  query.mockImplementation(async (sql: string) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [] };
    }
    if (sql.includes('SELECT matricule_number FROM identity.students')) {
      return { rows: [{ matricule_number: 'LMUI-26-0001' }] };
    }
    if (sql.includes('FROM devices.biometric_devices')) return { rows: [] };
    if (sql.includes('UPDATE devices.device_enrollment_challenges')) {
      return { rows: [{ challenge_id: challengeId }] };
    }
    if (sql.includes('INSERT INTO devices.biometric_devices')) {
      return {
        rows: [
          {
            id: '31',
            platform: 'ANDROID',
            key_id: 'a'.repeat(64),
            status: 'ACTIVE',
            security_level: null,
          },
        ],
      };
    }
    if (sql.includes('INSERT INTO audit.security_audit_logs')) {
      return { rows: [] };
    }
    throw new Error(`Unexpected transaction query: ${sql}`);
  });
}

beforeEach(() => {
  queryMock.mockReset();
  connectMock.mockReset();
  vi.stubEnv('JWT_SECRET', 'devices-proof-test-secret-with-at-least-thirty-two');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('biometric device proof-of-possession registration', () => {
  it('rejects an invalid signature before opening the registration transaction', async () => {
    const body = registrationBody();
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ ...body, proof_signature: Buffer.alloc(70, 0).toString('base64') });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('DEVICE_PROOF_INVALID');
    expect(queryMock).toHaveBeenCalledOnce();
    expect(String(queryMock.mock.calls[0][0])).toContain(
      'DEVICE_ENROLLMENT_FAILED',
    );
    expect(String(queryMock.mock.calls[0][0])).toContain(
      "jsonb_build_object('platform', $3::text)",
    );
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('atomically consumes a challenge, binds the proved key, and audits enrollment', async () => {
    const body = registrationBody();
    mockChallengeLookup(body.challenge);
    const clientQuery = vi.fn();
    mockTransaction(clientQuery);
    const release = vi.fn();
    connectMock.mockResolvedValueOnce({ query: clientQuery, release } as never);

    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(body);

    expect(response.status).toBe(201);
    expect(response.body.device).toMatchObject({
      id: '31',
      platform: 'ANDROID',
      status: 'ACTIVE',
      security_level: null,
    });
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('FROM identity.students'),
      expect.stringContaining('FROM devices.biometric_devices'),
      expect.stringContaining('UPDATE devices.device_enrollment_challenges'),
      expect.stringContaining('INSERT INTO devices.biometric_devices'),
      expect.stringContaining('INSERT INTO audit.security_audit_logs'),
      'COMMIT',
    ]);
    const insertCall = clientQuery.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO devices.biometric_devices'),
    );
    const auditCall = clientQuery.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO audit.security_audit_logs'),
    );
    expect(String(insertCall?.[0])).not.toContain('attestation');
    expect(insertCall?.[1]).toEqual([
      'LMUI-26-0001',
      'ANDROID',
      body.key_id,
      expect.any(String),
    ]);
    expect(String(auditCall?.[0])).toContain(
      "jsonb_build_object('platform', $3::text",
    );
    expect(release).toHaveBeenCalledOnce();
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('does not bind a key when another request consumed the challenge first', async () => {
    const body = registrationBody();
    mockChallengeLookup(body.challenge);
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT matricule_number FROM identity.students')) {
        return { rows: [{ matricule_number: 'LMUI-26-0001' }] };
      }
      if (sql.includes('FROM devices.biometric_devices')) return { rows: [] };
      if (sql.includes('UPDATE devices.device_enrollment_challenges')) {
        return { rows: [] };
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    });
    connectMock.mockResolvedValueOnce({
      query: clientQuery,
      release: vi.fn(),
    } as never);

    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(body);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_CHALLENGE_INVALID');
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO devices.biometric_devices'),
      ),
    ).toBe(false);
  });

  it('rolls back the challenge when the one-active-device constraint conflicts', async () => {
    const body = registrationBody();
    mockChallengeLookup(body.challenge);
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT matricule_number FROM identity.students')) {
        return { rows: [{ matricule_number: 'LMUI-26-0001' }] };
      }
      if (sql.includes('FROM devices.biometric_devices')) return { rows: [] };
      if (sql.includes('UPDATE devices.device_enrollment_challenges')) {
        return { rows: [{ challenge_id: challengeId }] };
      }
      if (sql.includes('INSERT INTO devices.biometric_devices')) {
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    });
    connectMock.mockResolvedValueOnce({
      query: clientQuery,
      release: vi.fn(),
    } as never);

    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(body);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_REGISTRATION_CONFLICT');
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
  });
});
