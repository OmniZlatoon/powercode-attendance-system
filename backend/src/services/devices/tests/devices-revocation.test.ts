import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const adminToken = () =>
  createStaffAccessToken({ staff_id: '10', role: 'ADMIN' }).token;

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'devices-revocation-test-secret-with-at-least-thirty-two');
  queryMock.mockReset();
});

describe('device revocation', () => {
  it('returns not found without creating an audit event for an unknown ID', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${adminToken()}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('DEVICE_NOT_FOUND');
    expect(String(queryMock.mock.calls[0][0])).toContain('DEVICE_REVOKED');
  });

  it('rejects repeat revocation of a device that is already inactive', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ status: 'REVOKED' }] } as never);

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${adminToken()}`);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEVICE_NOT_ACTIVE');
  });

  it('rejects malformed identifiers before querying PostgreSQL', async () => {
    const response = await request(app)
      .delete('/api/biometric/devices/not-an-id')
      .set('authorization', `Bearer ${adminToken()}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_DEVICE_ID');
    expect(queryMock).not.toHaveBeenCalled();
  });
});
