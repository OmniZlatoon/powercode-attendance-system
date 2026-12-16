import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/pool', () => ({
  pool: { connect: vi.fn(), query: vi.fn() },
}));

import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../src/services/identity/models/access-token';
import type { StaffRole } from '../src/services/identity/models/identity.model';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const jwtSecret = 'test-secret-with-more-than-thirty-two-bytes';

function staffToken(role: StaffRole): string {
  return createStaffAccessToken({ staff_id: '42', role }).token;
}

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', jwtSecret);
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('department endpoints', () => {
  it('lists departments publicly using the mobile API response shape', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ dept_id: '1', dept_name: 'SOFTWARE ENGINEERING' }],
    } as never);

    const response = await request(app).get('/api/departments');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [{ dept_id: '1', dept_name: 'SOFTWARE ENGINEERING' }],
    });
  });

  it('requires a bearer token to create a department', async () => {
    const response = await request(app)
      .post('/api/departments')
      .send({ dept_name: 'Computer Science' });

    expect(response.status).toBe(401);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('rejects student and lecturer tokens from department creation', async () => {
    const studentToken = createStudentAccessToken('LMUI-26-0001').token;
    const studentResponse = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ dept_name: 'Computer Science' });
    const lecturerResponse = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${staffToken('LECTURER')}`)
      .send({ dept_name: 'Computer Science' });

    expect(studentResponse.status).toBe(403);
    expect(lecturerResponse.status).toBe(403);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it.each<StaffRole>(['ADMIN', 'SUPER_ADMIN'])(
    'allows %s to create and audit a department',
    async role => {
      queryMock.mockResolvedValueOnce({
        rows: [{ dept_id: '2', dept_name: 'Computer Science' }],
      } as never);

      const response = await request(app)
        .post('/api/departments')
        .set('Authorization', `Bearer ${staffToken(role)}`)
        .send({ dept_name: '  Computer Science  ' });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        data: { dept_id: '2', dept_name: 'Computer Science' },
      });
      expect(queryMock).toHaveBeenCalledWith(
        expect.stringContaining('DEPARTMENT_CREATED'),
        ['Computer Science', '42'],
      );
    },
  );

  it('rejects invalid department input without querying the database', async () => {
    const token = staffToken('ADMIN');
    const blankName = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${token}`)
      .send({ dept_name: '   ' });
    const extraField = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${token}`)
      .send({ dept_name: 'Computer Science', created_by: 'client' });
    const tooLong = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${token}`)
      .send({ dept_name: 'D'.repeat(151) });

    expect(blankName.status).toBe(400);
    expect(extraField.status).toBe(400);
    expect(tooLong.status).toBe(400);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns a conflict when the department already exists case-insensitively', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${staffToken('ADMIN')}`)
      .send({ dept_name: 'software engineering' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DEPARTMENT_ALREADY_EXISTS');
  });

  it('does not expose database failure details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    queryMock.mockRejectedValueOnce(new Error('private database detail'));

    const response = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${staffToken('ADMIN')}`)
      .send({ dept_name: 'Computer Science' });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(response.body)).not.toContain(
      'private database detail',
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(
      'private database detail',
    );
  });
});
