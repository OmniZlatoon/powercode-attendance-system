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

function superAdminToken(): string {
  return createStaffAccessToken({ staff_id: '1', role: 'SUPER_ADMIN' }).token;
}

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'identity-test-secret-with-at-least-thirty-two-characters');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('GET /api/staff', () => {
  it('lists staff for SUPER_ADMIN without credential fields', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          staff_id: '2',
          staff_name: 'Example Lecturer',
          email: 'lecturer@example.edu',
          role: 'LECTURER',
          is_active: true,
          created_at: new Date('2026-01-05T08:00:00.000Z'),
          password: 'must-not-leak',
        },
      ],
    } as never);

    const response = await request(app)
      .get('/api/staff')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      items: [
        {
          staff_id: '2',
          staff_name: 'Example Lecturer',
          email: 'lecturer@example.edu',
          role: 'LECTURER',
          is_active: true,
          created_at: '2026-01-05T08:00:00.000Z',
        },
      ],
      pagination: { limit: 50, offset: 0, has_more: false },
    });
    expect(queryMock.mock.calls[0][0]).not.toContain('password');
    expect(queryMock.mock.calls[0][1]).toEqual([51, 0, null]);
  });

  it('filters by role and reports has_more', async () => {
    const row = (id: string) => ({
      staff_id: id,
      staff_name: `Lecturer ${id}`,
      email: `l${id}@example.edu`,
      role: 'LECTURER',
      is_active: true,
      created_at: '2026-01-05T08:00:00.000Z',
    });
    queryMock.mockResolvedValueOnce({ rows: [row('2'), row('3')] } as never);

    const response = await request(app)
      .get('/api/staff?role=LECTURER&limit=1&offset=4')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.pagination).toEqual({ limit: 1, offset: 4, has_more: true });
    expect(queryMock.mock.calls[0][1]).toEqual([2, 4, 'LECTURER']);
  });

  it.each([
    ['/api/staff?role=STUDENT', 'INVALID_STAFF_ROLE'],
    ['/api/staff?role=lecturer', 'INVALID_STAFF_ROLE'],
    ['/api/staff?limit=0', 'INVALID_PAGINATION'],
    ['/api/staff?limit=101', 'INVALID_PAGINATION'],
    ['/api/staff?offset=-1', 'INVALID_PAGINATION'],
  ])('rejects %s with %s', async (url, code) => {
    const response = await request(app)
      .get(url)
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(code);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('refuses ADMIN principals', async () => {
    const token = createStaffAccessToken({ staff_id: '5', role: 'ADMIN' }).token;

    const response = await request(app)
      .get('/api/staff')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(queryMock).not.toHaveBeenCalled();
  });
});
