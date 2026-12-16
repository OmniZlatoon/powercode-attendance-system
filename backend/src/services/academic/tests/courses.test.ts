import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';
import { createHmac } from 'node:crypto';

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

describe('academic course endpoints', () => {
  it('lists courses for an authenticated staff or student principal', async () => {
    const staffToken = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;
    queryMock.mockResolvedValueOnce({
      rows: [
        { course_id: '1', course_name: 'Software Testing', course_code: 'SWE400' },
      ],
    } as never);

    const staffResponse = await request(app)
      .get('/api/courses')
      .set('authorization', `Bearer ${staffToken}`);

    expect(staffResponse.status).toBe(200);
    expect(staffResponse.body).toEqual({
      data: [
        { course_id: '1', course_name: 'Software Testing', course_code: 'SWE400' },
      ],
    });

    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      sub: 'STU-001',
      matricule_number: 'STU-001',
      principalType: 'STUDENT',
      role: 'STUDENT',
      iss: 'powercode-attendance-api',
      aud: 'powercode-api',
      iat: now,
      exp: now + 900,
    })).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const signature = createHmac('sha256', 'academic-test-secret-with-at-least-thirty-two-characters')
      .update(signingInput)
      .digest('base64url');
    const studentToken = `${signingInput}.${signature}`;
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const studentResponse = await request(app)
      .get('/api/courses')
      .set('authorization', `Bearer ${studentToken}`);

    expect(studentResponse.status).toBe(200);
    expect(studentResponse.body).toEqual({ data: [] });
  });

  it('requires authentication when listing courses', async () => {
    const response = await request(app).get('/api/courses');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('creates a course for SUPER_ADMIN and includes an audit SQL write', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({
      rows: [{
        course_id: '12',
        course_name: 'Software Testing',
        course_code: 'SWE400',
      }],
    } as never);

    const response = await request(app)
      .post('/api/courses')
      .set('authorization', `Bearer ${token}`)
      .send({
      course_name: 'Software Testing',
      course_code: 'swe400',
      });

    expect(response.status).toBe(201);
    expect(response.body.course).toEqual({
      course_id: '12',
      course_name: 'Software Testing',
      course_code: 'SWE400',
    });
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
    expect(queryMock.mock.calls[0][1]).toEqual([
      'Software Testing',
      'SWE400',
      '1',
    ]);
  });

  it('rejects invalid course input before querying', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;

    const response = await request(app)
      .post('/api/courses')
      .set('authorization', `Bearer ${token}`)
      .send({ course_name: '', course_code: 'TOO-LONG-CODE-123456' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('rejects duplicate course codes', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .post('/api/courses')
      .set('authorization', `Bearer ${token}`)
      .send({ course_name: 'Existing Course', course_code: 'SWE400' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('COURSE_CODE_ALREADY_EXISTS');
  });

  it('blocks lecturers from creating courses', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .post('/api/courses')
      .set('authorization', `Bearer ${token}`)
      .send({ course_name: 'Software Testing', course_code: 'SWE400' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(queryMock).not.toHaveBeenCalled();
  });
});
