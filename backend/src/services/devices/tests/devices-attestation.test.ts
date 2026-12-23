import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
}));

vi.mock('../models/device-attestation', () => ({
  verifyDeviceAttestation: vi.fn(),
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStudentAccessToken } from '../../identity/models/access-token';
import { DeviceAttestationConfigurationError } from '../models/attestation-common';
import { verifyDeviceAttestation } from '../models/device-attestation';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const verifyMock = vi.mocked(verifyDeviceAttestation);
const studentToken = () => createStudentAccessToken('LMUI-26-0001').token;
const enrollmentChallenge = randomBytes(32);
const challengeId = 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56';
const verifiedAttestation = {
  security_level: 'TEE' as const,
  attestation_key_id: null,
  attestation_public_key_pem: null,
  evidence_sha256: Buffer.alloc(32, 1),
};

function registrationBody(platform: 'ANDROID' | 'IOS' = 'ANDROID') {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' });
  return {
    challenge_id: challengeId,
    challenge: enrollmentChallenge.toString('base64url'),
    platform,
    key_id: createHash('sha256').update(publicKey).digest('hex'),
    public_key_format: 'SPKI_DER_BASE64',
    public_key: publicKey.toString('base64'),
    ...(platform === 'IOS'
      ? { attestation_key_id: randomBytes(32).toString('base64url') }
      : {}),
    attestation_object: Buffer.from('attestation').toString('base64url'),
  };
}

function mockChallengeLookup() {
  queryMock.mockResolvedValueOnce({
    rows: [
      {
        challenge_hash: createHash('sha256').update(enrollmentChallenge).digest(),
      },
    ],
  } as never);
}

function mockTransaction(
  query: ReturnType<typeof vi.fn>,
  deviceResult: { rows: Record<string, unknown>[] } = {
    rows: [
      {
        id: '31',
        platform: 'ANDROID',
        key_id: 'a'.repeat(64),
        status: 'ACTIVE',
        security_level: 'TEE',
      },
    ],
  },
) {
  query.mockImplementation(async (sql: string) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [] };
    }
    if (sql.includes('UPDATE devices.device_enrollment_challenges')) {
      return { rows: [{ challenge_id: challengeId }] };
    }
    if (sql.includes('INSERT INTO devices.biometric_devices')) {
      return deviceResult;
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
  verifyMock.mockReset();
  enrollmentChallenge.fill(randomBytes(32));
  vi.stubEnv('JWT_SECRET', 'devices-attestation-test-secret-over-thirty-two');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('device attestation requirements', () => {
  it('fails closed when platform attestation configuration is unavailable', async () => {
    mockChallengeLookup();
    verifyMock.mockRejectedValueOnce(new DeviceAttestationConfigurationError());
    const body = registrationBody();
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(body);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DEVICE_ATTESTATION_UNAVAILABLE');
    expect(JSON.stringify(response.body)).not.toContain(body.attestation_object);
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('rejects invalid, expired, or replayed challenges before attestation work', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(registrationBody());

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_CHALLENGE_INVALID');
    expect(verifyMock).not.toHaveBeenCalled();
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('atomically consumes the challenge, registers the verified device, and audits it', async () => {
    mockChallengeLookup();
    verifyMock.mockResolvedValueOnce(verifiedAttestation);
    const clientQuery = vi.fn();
    mockTransaction(clientQuery);
    const release = vi.fn();
    connectMock.mockResolvedValueOnce({ query: clientQuery, release } as never);

    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send(registrationBody());

    expect(response.status).toBe(201);
    expect(response.body.device).toMatchObject({
      id: '31',
      platform: 'ANDROID',
      status: 'ACTIVE',
      security_level: 'TEE',
    });
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('UPDATE devices.device_enrollment_challenges'),
      expect.stringContaining('INSERT INTO devices.biometric_devices'),
      expect.stringContaining('INSERT INTO audit.security_audit_logs'),
      'COMMIT',
    ]);
    expect(release).toHaveBeenCalledOnce();
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('does not insert a device when another request consumed the challenge first', async () => {
    mockChallengeLookup();
    verifyMock.mockResolvedValueOnce(verifiedAttestation);
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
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
      .send(registrationBody());

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_CHALLENGE_INVALID');
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO devices.biometric_devices'),
      ),
    ).toBe(false);
  });

  it('rolls back a duplicate active-device or App Attest key conflict', async () => {
    mockChallengeLookup();
    verifyMock.mockResolvedValueOnce(verifiedAttestation);
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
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
      .send(registrationBody('IOS'));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_REGISTRATION_CONFLICT');
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
  });
});
