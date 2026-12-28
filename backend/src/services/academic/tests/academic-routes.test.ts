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
  vi.stubEnv(
    'JWT_SECRET',
    'academic-test-secret-with-at-least-thirty-two-characters',
  );
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('academic lecturer-course routes', () => {
  it('blocks lecturer and student principals from assigning lecturers', async () => {
    const token = createStaffAccessToken({
      staff_id: '21',
      role: 'LECTURER',
    }).token;

    const departmentResponse = await request(app)
      .post('/api/courses/12/lecturers/21')
      .set('authorization', `Bearer ${token}`)

    expect(departmentResponse.status).toBe(403);
    expect(departmentResponse.body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('assigns an active lecturer to a course for SUPER_ADMIN', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({
      rows: [{ staff_id: '21', course_id: '12' }],
    } as never);

    const courseResponse = await request(app)
      .post('/api/courses/12/lecturers/21')
      .set('authorization', `Bearer ${token}`)

    expect(courseResponse.status).toBe(201);
    expect(courseResponse.body.assignment).toEqual({
      staff_id: '21',
      course_id: '12',
    });
    expect(queryMock.mock.calls[0][0]).toContain('academic.lecturer_courses');
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
  });

  it('returns 404 when the lecturer or course does not exist', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .post('/api/courses/999/lecturers/999')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('LECTURER_OR_COURSE_NOT_FOUND');
  });

  it('returns 200 without a second write when the lecturer is already assigned', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ staff_id: '21', course_id: '12' }] } as never);

    const response = await request(app)
      .post('/api/courses/12/lecturers/21')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.assignment).toEqual({ staff_id: '21', course_id: '12' });
    expect(queryMock).toHaveBeenCalledTimes(2);
    expect(queryMock.mock.calls[1][0]).toMatch(/^\s*SELECT/);
    expect(queryMock.mock.calls[1][1]).toEqual(['21', '12']);
  });

  it('removes an existing lecturer-course assignment', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({ rows: [{ staff_id: '21', course_id: '12' }], rowCount: 1 } as never);

    const response = await request(app)
      .delete('/api/courses/12/lecturers/21')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.assignment).toEqual({ staff_id: '21', course_id: '12' });
  });

  it('returns 404 when removing a missing assignment', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const response = await request(app)
      .delete('/api/courses/12/lecturers/21')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ASSIGNMENT_NOT_FOUND');
  });
});
