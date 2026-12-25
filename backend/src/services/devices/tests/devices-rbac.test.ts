import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'devices-rbac-test-secret-with-at-least-thirty-two');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('device role requirements', () => {
  it.each(['LECTURER', 'ADMIN'] as const)(
    'does not allow %s to list enrolled devices',
    async (role) => {
      const token = createStaffAccessToken({
        staff_id: '20',
        role,
      }).token;

      const response = await request(app)
        .get('/api/biometric/devices')
        .set('authorization', `Bearer ${token}`);

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
      expect(queryMock).not.toHaveBeenCalled();
    },
  );

  it('does not allow lecturer revocation', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'SUPER_ADMIN'] as const)(
    'allows %s to reach device revocation',
    async (role) => {
      queryMock
        .mockResolvedValueOnce({ rows: [] } as never)
        .mockResolvedValueOnce({ rows: [] } as never);
      const token = createStaffAccessToken({
        staff_id: role === 'ADMIN' ? '10' : '1',
        role,
      }).token;

      const response = await request(app)
        .delete('/api/biometric/devices/12')
        .set('authorization', `Bearer ${token}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('DEVICE_NOT_FOUND');
      expect(queryMock).toHaveBeenCalledOnce();
    },
  );
});
