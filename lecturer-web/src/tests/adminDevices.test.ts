import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  app,
  connectMock,
  hasQueryContaining,
  queueQueryRows,
  resetDatabaseMocks,
  staffToken,
  studentToken,
} from './backendTestSupport';

const deviceStatuses = ['ACTIVE', 'INVALIDATED', 'REVOKED', 'UNSUPPORTED'] as const;

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'admin-device-contract-secret-at-least-32-bytes');
  resetDatabaseMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('admin device contracts', () => {
  it('returns only device metadata for a student matricule lookup', async () => {
    queueQueryRows([{
      id: '12',
      platform: 'ANDROID',
      key_id: 'key-12',
      security_level: 'TEE',
      status: 'ACTIVE',
      created_at: '2026-12-28T10:00:00.000Z',
      revoked_at: null,
    }]);

    const response = await request(app)
      .get('/api/biometric/devices/matricule/LMUI-26-0001')
      .set('authorization', `Bearer ${staffToken('SUPER_ADMIN', '1')}`);

    expect(response.status).toBe(200);
    expect(response.body.device).toMatchObject({
      id: '12',
      platform: 'ANDROID',
      key_id: 'key-12',
      security_level: 'TEE',
      status: 'ACTIVE',
      created_at: expect.any(String),
      revoked_at: null,
    });
    const serialized = JSON.stringify(response.body).toLowerCase();
    for (const forbidden of ['biometric_image', 'template', 'embedding', 'private_key']) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('lists all documented device lifecycle statuses without exposing biometric secrets', async () => {
    queueQueryRows(deviceStatuses.map((status, index) => ({
      id: String(index + 1),
      matricule_number: `LMUI-26-000${index + 1}`,
      fullname: `Student ${index + 1}`,
      platform: 'ANDROID',
      status,
      created_at: new Date('2026-12-28T10:00:00.000Z'),
      revoked_at: status === 'REVOKED' ? new Date('2026-12-28T11:00:00.000Z') : null,
    })));

    const response = await request(app)
      .get('/api/biometric/devices')
      .set('authorization', `Bearer ${staffToken('SUPER_ADMIN', '1')}`);

    expect(response.status).toBe(200);
    expect(response.body.devices.map((device: { status: string }) => device.status))
      .toEqual(expect.arrayContaining([...deviceStatuses]));
    const serialized = JSON.stringify(response.body).toLowerCase();
    for (const forbidden of ['biometric_image', 'template', 'embedding', 'private_key']) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('revokes an active binding and stamps revoked_at', async () => {
    queueQueryRows([{
      id: '12',
      status: 'REVOKED',
      revoked_at: '2026-12-28T11:00:00.000Z',
    }]);

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${staffToken('ADMIN', '10')}`);

    expect(response.status).toBe(200);
    expect(response.body.device).toMatchObject({
      id: '12',
      status: 'REVOKED',
      revoked_at: expect.any(String),
    });
    expect(hasQueryContaining("SET status = 'REVOKED'")).toBe(true);
    expect(hasQueryContaining('DELETE FROM devices.biometric_devices')).toBe(false);
  });

  it('rejects check-in attempts from a revoked device', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ device_id: '12', qr_token: 'expired-or-revoked-device-token' });

    expect([401, 403, 409]).toContain(response.status);
  });

  it('allows an invalidated binding to start re-enrollment without an active duplicate', async () => {
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT matricule_number FROM identity.students')) {
        return { rows: [{ matricule_number: 'LMUI-26-0001' }] };
      }
      if (sql.includes('FROM devices.biometric_devices')) return { rows: [] };
      if (sql.includes('DELETE FROM devices.device_enrollment_challenges')) return { rows: [] };
      if (sql.includes('UPDATE devices.device_enrollment_challenges')) return { rows: [] };
      if (sql.includes('INSERT INTO devices.device_enrollment_challenges')) {
        return {
          rows: [{
            challenge_id: 'f4e3fd5e-2c2f-4bb7-843a-97ec9e477ca2',
            expires_at: new Date('2026-12-28T12:05:00.000Z'),
          }],
        };
      }
      throw new Error(`Unexpected enrollment query: ${sql}`);
    });
    connectMock.mockResolvedValueOnce({ query: clientQuery, release: vi.fn() } as never);

    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({});

    expect(response.status).toBe(201);
    expect(response.body.challenge_id).toBe('f4e3fd5e-2c2f-4bb7-843a-97ec9e477ca2');
    expect(Buffer.from(response.body.challenge, 'base64url')).toHaveLength(32);
  });

  it.each([
    ['LECTURER', () => staffToken('LECTURER')],
    ['STUDENT', () => studentToken()],
  ] as const)('rejects %s device revocation attempts', async (_role, getToken) => {
    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${getToken()}`);

    expect(response.status).toBe(403);
  });
});
