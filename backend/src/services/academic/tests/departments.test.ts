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
  vi.stubEnv('JWT_SECRET', 'academic-test-secret-with-at-least-thirty-two-characters');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('academic department endpoints', () => {
  it('lists departments ordered by name', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        { dept_id: '2', dept_name: 'Computer Science' },
        { dept_id: '1', dept_name: 'Software Engineering' },
      ],
    } as never);

    const response = await request(app).get('/api/departments');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [
        { dept_id: '2', dept_name: 'Computer Science' },
        { dept_id: '1', dept_name: 'Software Engineering' },
      ],
    });
    expect(queryMock).toHaveBeenCalledOnce();
    expect(queryMock.mock.calls[0][0]).toContain(
      'FROM academic.departments ORDER BY dept_name',
    );
  });

  it('returns an empty data array when no departments exist', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app).get('/api/departments');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [] });
  });

  it('returns a safe server error when the database query fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    queryMock.mockRejectedValueOnce(new Error('department database detail'));

    const response = await request(app).get('/api/departments');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred.',
      },
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('department database detail');
  });

  it('creates a department for SUPER_ADMIN with an audit SQL write', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({
      rows: [{ dept_id: '9', dept_name: 'Computer Science' }],
    } as never);

    const response = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${token}`)
      .send({ dept_name: 'Computer Science' });

    expect(response.status).toBe(201);
    expect(response.body.department).toEqual({
      dept_id: '9',
      dept_name: 'Computer Science',
    });
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
  });

  it('rejects invalid department names before querying', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;

    const response = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${token}`)
      .send({ dept_name: 'x'.repeat(151) });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns 409 when a department already exists', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${token}`)
      .send({ dept_name: 'Computer Science' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEPARTMENT_ALREADY_EXISTS');
  });

  it('blocks lecturers and regular users from creating departments', async () => {
    const lecturerToken = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const unauthenticated = await request(app)
      .post('/api/departments')
      .send({ dept_name: 'Computer Science' });
    const lecturer = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${lecturerToken}`)
      .send({ dept_name: 'Computer Science' });

    expect(unauthenticated.status).toBe(401);
    expect(lecturer.status).toBe(403);
    expect(lecturer.body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(queryMock).not.toHaveBeenCalled();
  });
});
