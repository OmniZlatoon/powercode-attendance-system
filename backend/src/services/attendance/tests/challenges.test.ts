import { generateKeyPairSync } from 'node:crypto';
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
import { issueQrToken } from '../../sessions/models/qr-signing';
import { ONLINE_CHALLENGE_TTL_SECONDS } from '../models/attendance-verification.model';
import { configureTestEnvironment, mockTransactionClient } from './attendance-fixtures';

const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const matricule = 'LMUI-26-0001';

function studentToken() {
  return createStudentAccessToken(matricule).token;
}

function happyPathHandler(overrides: {
  session?: unknown[];
  device?: unknown[];
  recorded?: unknown[];
  inserted?: unknown[];
} = {}) {
  return mockTransactionClient((sql) => {
    if (sql.includes('FROM sessions.attendance_sessions')) {
      return { rows: overrides.session ?? [{ status: 'OPEN' }] };
    }
    if (sql.includes('FROM devices.biometric_devices')) {
      return { rows: overrides.device ?? [{ id: '31' }] };
    }
    if (sql.includes('FROM attendance.attendance_records')) {
      return { rows: overrides.recorded ?? [] };
    }
    if (sql.includes('INSERT INTO attendance.authentication_challenges')) {
      return {
        rows: overrides.inserted ?? [
          { id: '501', expires_at: new Date(Date.now() + ONLINE_CHALLENGE_TTL_SECONDS * 1000) },
        ],
      };
    }
    return undefined;
  });
}

beforeEach(() => {
  configureTestEnvironment();
  queryMock.mockReset();
  connectMock.mockReset();
  queryMock.mockResolvedValue({ rows: [] } as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function auditReasons(): unknown[] {
  return queryMock.mock.calls
    .filter(([sql]) => String(sql).includes('INSERT INTO audit.security_audit_logs'))
    .map(([, params]) => (params as unknown[])[4]);
}

describe('POST /api/attendance/challenges', () => {
  it('requires a student bearer token', async () => {
    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .send({ qr_token: issueQrToken('12').token });

    expect(response.status).toBe(401);
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('rejects a staff token on the student check-in channel', async () => {
    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${createStaffAccessToken({ staff_id: '7', role: 'LECTURER' }).token}`)
      .send({ qr_token: issueQrToken('12').token });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('STUDENT_ACCESS_REQUIRED');
  });

  it('rejects malformed request bodies before touching the database', async () => {
    for (const body of [{}, { qr_token: '' }, { qr_token: 'x', extra: true }]) {
      const response = await request(createApp())
        .post('/api/attendance/challenges')
        .set('authorization', `Bearer ${studentToken()}`)
        .send(body);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_ATTENDANCE_CHALLENGE');
    }
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('issues a single-use 32-byte nonce that expires in under 60 seconds', async () => {
    const qr = issueQrToken('12');
    const tx = happyPathHandler();
    connectMock.mockResolvedValue(tx.client as never);

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ qr_token: qr.token });

    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['server-timing']).toMatch(/^app;dur=\d+(\.\d)?$/);
    expect(response.body).toEqual({
      challenge_id: '501',
      nonce: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expires_at: expect.any(String),
    });
    expect(Buffer.from(response.body.nonce, 'base64url')).toHaveLength(32);
    expect(Date.parse(response.body.expires_at) - Date.now()).toBeLessThan(60_000);

    const insertParams = tx.paramsOf('INSERT INTO attendance.authentication_challenges');
    expect(insertParams?.[0]).toBe(matricule);
    expect(insertParams?.[1]).toBe('31');
    expect(insertParams?.[2]).toBe('12');
    expect(Buffer.from(insertParams?.[3] as Buffer).toString('base64url')).toBe(
      response.body.nonce,
    );
    expect(insertParams?.[4]).toBe(qr.token_id);
    expect(tx.ran('COMMIT')).toBe(true);
    expect(tx.client.release).toHaveBeenCalled();
  });

  it('rejects a QR token signed by an unknown key and audits it', async () => {
    const qr = issueQrToken('12');
    const { privateKey } = generateKeyPairSync('ed25519');
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ qr_token: qr.token });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_QR_TOKEN');
    expect(auditReasons()).toEqual(['QR_INVALID_SIGNATURE']);
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('rejects a tampered payload even when the header and signature are intact', async () => {
    const [header, payload, signature] = issueQrToken('12').token.split('.');
    const altered = JSON.parse(Buffer.from(payload, 'base64url').toString());
    altered.sub = '13';
    const token = [header, Buffer.from(JSON.stringify(altered)).toString('base64url'), signature].join('.');

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ qr_token: token });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_QR_TOKEN');
  });

  it('judges QR expiry by server time only and audits expired scans', async () => {
    const expired = issueQrToken('12', Date.now() - 60_000);

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .set('date', new Date(Date.now() - 120_000).toUTCString())
      .send({ qr_token: expired.token });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('QR_TOKEN_EXPIRED');
    expect(auditReasons()).toEqual(['QR_EXPIRED']);
  });

  it('fails closed when QR signing keys are not configured', async () => {
    const qr = issueQrToken('12');
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', '');

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ qr_token: qr.token });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('QR_SIGNING_UNAVAILABLE');
  });

  it.each([
    ['unknown session', { session: [] }, 404, 'SESSION_NOT_FOUND'],
    ['closed session', { session: [{ status: 'CLOSED' }] }, 409, 'SESSION_NOT_OPEN'],
    ['no active device', { device: [] }, 403, 'ACTIVE_DEVICE_REQUIRED'],
    ['attendance already recorded', { recorded: [{ '?column?': 1 }] }, 409, 'ATTENDANCE_ALREADY_RECORDED'],
    ['QR already used by this student', { inserted: [] }, 409, 'QR_TOKEN_ALREADY_USED'],
  ] as const)('rejects %s', async (_label, overrides, status, code) => {
    const tx = happyPathHandler(overrides as never);
    connectMock.mockResolvedValue(tx.client as never);

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ qr_token: issueQrToken('12').token });

    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
    expect(response.body).not.toHaveProperty('nonce');
  });

  it('audits security-relevant challenge refusals', async () => {
    for (const overrides of [{ device: [] }, { inserted: [] }]) {
      connectMock.mockResolvedValue(happyPathHandler(overrides).client as never);
      await request(createApp())
        .post('/api/attendance/challenges')
        .set('authorization', `Bearer ${studentToken()}`)
        .send({ qr_token: issueQrToken('12').token });
    }

    expect(auditReasons()).toEqual(['DEVICE_NOT_ACTIVE', 'QR_REPLAY']);
  });

  it('rolls back and hides details when the database fails', async () => {
    const tx = mockTransactionClient((sql) => {
      if (sql.includes('FROM sessions.attendance_sessions')) throw new Error('db down: secret');
      return undefined;
    });
    connectMock.mockResolvedValue(tx.client as never);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await request(createApp())
      .post('/api/attendance/challenges')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ qr_token: issueQrToken('12').token });

    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('secret');
    expect(tx.ran('ROLLBACK')).toBe(true);
  });
});
