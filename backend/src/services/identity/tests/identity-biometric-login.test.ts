import {
  createHash,
  generateKeyPairSync,
  sign,
} from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { verifyAccessToken } from '../models/access-token';
import { studentBiometricLoginTranscript } from '../models/student-biometric-login';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const matriculeNumber = 'LMUI-26-0001';
const challengeId = 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56';

function createLoginProof() {
  const challenge = Buffer.alloc(32, 0x2a).toString('base64url');
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const input = {
    matricule_number: matriculeNumber,
    challenge_id: challengeId,
    challenge,
    proof_signature: '',
  };
  input.proof_signature = sign(
    'sha256',
    studentBiometricLoginTranscript(input),
    pair.privateKey,
  ).toString('base64');
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  if (typeof publicKeyPem !== 'string') {
    throw new Error('The generated test public key was not PEM encoded.');
  }
  return {
    input,
    publicKeyPem,
  };
}

function mockLoginTransaction(
  query: ReturnType<typeof vi.fn>,
  input: ReturnType<typeof createLoginProof>['input'],
  publicKeyPem: string,
  challengeHash = createHash('sha256')
    .update(Buffer.from(input.challenge, 'base64url'))
    .digest(),
) {
  const loginChallenge = {
    challenge_hash: challengeHash,
    device_id: '31',
    matricule_number: matriculeNumber,
    public_key_pem: publicKeyPem,
    fullname: 'Student Example',
    email: 'student@example.edu',
    department_id: '4',
    department_name: 'Computer Science',
    level: 300,
  };
  query.mockImplementation(async (sql: string) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [] };
    }
    if (sql.includes('FROM devices.student_biometric_login_challenges')) {
      return { rows: [loginChallenge] };
    }
    if (sql.includes('UPDATE devices.student_biometric_login_challenges')) {
      return { rows: [{ challenge_id: challengeId }] };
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
  vi.stubEnv('JWT_SECRET', 'biometric-login-test-secret-with-at-least-thirty-two');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('student biometric sign-in', () => {
  it('issues a challenge without revealing whether the account has a device', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .post('/api/auth/student/biometric/challenge')
      .send({ matricule_number: matriculeNumber });

    expect(response.status).toBe(201);
    expect(Object.keys(response.body).sort()).toEqual([
      'challenge',
      'challenge_id',
      'expires_at',
    ]);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it('stores a challenge against the active device and returns only public challenge data', async () => {
    const expiresAt = new Date('2026-12-25T05:25:00.000Z');
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ id: '31' }] } as never)
      .mockResolvedValueOnce({ rows: [{ expires_at: expiresAt }] } as never);

    const response = await request(app)
      .post('/api/auth/student/biometric/challenge')
      .send({ matricule_number: matriculeNumber });

    expect(response.status).toBe(201);
    expect(response.body.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.body.challenge_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(response.body.expires_at).toBe(expiresAt.toISOString());
    expect(queryMock.mock.calls[2][0]).toContain(
      'devices.student_biometric_login_challenges',
    );
  });

  it('issues a student session after verifying and consuming the device proof', async () => {
    const { input, publicKeyPem } = createLoginProof();
    const clientQuery = vi.fn();
    mockLoginTransaction(clientQuery, input, publicKeyPem);
    const release = vi.fn();
    connectMock.mockResolvedValueOnce({
      query: clientQuery,
      release,
    } as never);

    const response = await request(app)
      .post('/api/auth/student/biometric/login')
      .send(input);

    expect(response.status).toBe(200);
    expect(response.body.student).toEqual({
      matricule_number: matriculeNumber,
      fullname: 'Student Example',
      email: 'student@example.edu',
      department_id: '4',
      department_name: 'Computer Science',
      level: 300,
    });
    const accessToken = response.body.access_token;
    expect(typeof accessToken).toBe('string');
    if (typeof accessToken !== 'string') {
      throw new Error('Biometric login did not return a string access token.');
    }
    expect(verifyAccessToken(accessToken)?.principalType).toBe('STUDENT');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('FOR UPDATE OF challenge, device'),
      expect.stringContaining('SET consumed_at = now()'),
      expect.stringContaining('INSERT INTO audit.security_audit_logs'),
      'COMMIT',
    ]);
    expect(release).toHaveBeenCalledOnce();
  });

  it('consumes and audits an invalid proof without issuing a session', async () => {
    const { input, publicKeyPem } = createLoginProof();
    const invalidProof = {
      ...input,
      proof_signature: sign(
        'sha256',
        Buffer.from('different transcript'),
        generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey,
      ).toString('base64'),
    };
    const clientQuery = vi.fn();
    mockLoginTransaction(clientQuery, input, publicKeyPem);
    const release = vi.fn();
    connectMock.mockResolvedValueOnce({
      query: clientQuery,
      release,
    } as never);

    const response = await request(app)
      .post('/api/auth/student/biometric/login')
      .send(invalidProof);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('FOR UPDATE OF challenge, device'),
      expect.stringContaining('SET consumed_at = now()'),
      expect.stringContaining('INSERT INTO audit.security_audit_logs'),
      'COMMIT',
    ]);
    expect(release).toHaveBeenCalledOnce();
  });

  it('rejects challenge bytes that do not match the stored digest', async () => {
    const { input, publicKeyPem } = createLoginProof();
    const clientQuery = vi.fn();
    mockLoginTransaction(
      clientQuery,
      input,
      publicKeyPem,
      Buffer.alloc(32, 0x55),
    );
    connectMock.mockResolvedValueOnce({
      query: clientQuery,
      release: vi.fn(),
    } as never);

    const response = await request(app)
      .post('/api/auth/student/biometric/login')
      .send(input);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('FOR UPDATE OF challenge, device'),
      'ROLLBACK',
    ]);
  });

  it('rejects malformed and replayed biometric requests', async () => {
    const malformed = await request(app)
      .post('/api/auth/student/biometric/login')
      .send({ matricule_number: matriculeNumber });
    expect(malformed.status).toBe(400);

    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM devices.student_biometric_login_challenges')) {
        return { rows: [] };
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    });
    connectMock.mockResolvedValueOnce({
      query: clientQuery,
      release: vi.fn(),
    } as never);
    const { input } = createLoginProof();
    const replay = await request(app)
      .post('/api/auth/student/biometric/login')
      .send(input);

    expect(replay.status).toBe(401);
    expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
  });
});
