import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'identity-test-secret-with-at-least-thirty-two-characters');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('staff governance role matrix', () => {
  it('rejects unauthenticated staff listing', async () => {
    const response = await request(app).get('/api/staff');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('rejects lecturer access to staff listing', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .get('/api/staff')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
  });

  it('rejects ADMIN and LECTURER role updates', async () => {
    for (const role of ['LECTURER', 'ADMIN'] as const) {
      const token = createStaffAccessToken({
        staff_id: role === 'LECTURER' ? '20' : '10',
        role,
      }).token;

      const response = await request(app)
        .patch('/api/staff/42/role')
        .set('authorization', `Bearer ${token}`)
        .send({ role: 'SUPER_ADMIN' });

      expect(response.status).toBe(403);
      expect(queryMock).not.toHaveBeenCalled();
    }
  });

  it('allows SUPER_ADMIN to reach the planned role update route', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;

    const response = await request(app)
      .patch('/api/staff/42/role')
      .set('authorization', `Bearer ${token}`)
      .send({ role: 'ADMIN' });

    expect(response.status).toBe(501);
  });
});
