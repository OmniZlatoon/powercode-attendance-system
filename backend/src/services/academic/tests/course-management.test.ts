import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(async () => client), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);

const COURSE = { course_id: '12', course_name: 'Software Construction', course_code: 'SWE301' };

function token(role: 'LECTURER' | 'ADMIN' | 'SUPER_ADMIN' = 'SUPER_ADMIN'): string {
  return `Bearer ${createStaffAccessToken({ staff_id: '1', role }).token}`;
}

/** Answers transaction-control statements and replays `rows` for the rest. */
function scriptTransaction(...results: { rows: unknown[]; rowCount?: number }[]): void {
  client.query.mockImplementation(async (sql: string) => {
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql)) return { rows: [] };
    const next = results.shift();
    if (!next) throw new Error(`Unexpected query: ${sql}`);
    return next;
  });
}

function statements(): string[] {
  return client.query.mock.calls.map((call) => String(call[0]));
}

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'academic-test-secret-with-at-least-thirty-two-characters');
  queryMock.mockReset();
  client.query.mockReset();
  client.release.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/courses/:course_id', () => {
  it('returns the course with its assigned lecturers', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [COURSE] } as never)
      .mockResolvedValueOnce({
        rows: [
          {
            staff_id: '2',
            staff_name: 'Example Lecturer',
            email: 'lecturer@example.edu',
            is_active: true,
            assigned_at: new Date('2026-02-01T09:00:00.000Z'),
          },
        ],
      } as never);

    const response = await request(app).get('/api/courses/12').set('authorization', token('ADMIN'));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      course: {
        ...COURSE,
        lecturers: [
          {
            staff_id: '2',
            staff_name: 'Example Lecturer',
            email: 'lecturer@example.edu',
            is_active: true,
            assigned_at: '2026-02-01T09:00:00.000Z',
          },
        ],
      },
    });
  });

  it('returns 404 for a missing course and 400 for an invalid ID', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);
    const missing = await request(app).get('/api/courses/99').set('authorization', token());
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('COURSE_NOT_FOUND');

    const invalid = await request(app).get('/api/courses/0').set('authorization', token());
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('INVALID_COURSE_ID');
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it('refuses lecturers', async () => {
    const response = await request(app).get('/api/courses/12').set('authorization', token('LECTURER'));
    expect(response.status).toBe(403);
    expect(queryMock).not.toHaveBeenCalled();
  });
});

describe('GET /api/courses/:course_id/lecturers', () => {
  it('lists assigned lecturers', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never)
      .mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .get('/api/courses/12/lecturers')
      .set('authorization', token());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ course_id: '12', lecturers: [] });
  });

  it('returns 404 when the course does not exist', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .get('/api/courses/12/lecturers')
      .set('authorization', token());

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('COURSE_NOT_FOUND');
  });
});

describe('PATCH /api/courses/:course_id', () => {
  it('updates the name and normalized code, then audits in one transaction', async () => {
    const updated = { course_id: '12', course_name: 'Software Construction II', course_code: 'SWE302' };
    scriptTransaction(
      { rows: [] }, // advisory lock
      { rows: [COURSE] }, // FOR UPDATE
      { rows: [] }, // code clash check
      { rows: [updated] }, // UPDATE
      { rows: [] }, // audit
    );

    const response = await request(app)
      .patch('/api/courses/12')
      .set('authorization', token())
      .send({ course_name: '  Software Construction II ', course_code: ' swe302 ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ course: updated });
    const sql = statements();
    expect(sql[0]).toBe('BEGIN');
    expect(sql.at(-1)).toBe('COMMIT');
    expect(client.query.mock.calls[4][1]).toEqual(['12', 'Software Construction II', 'SWE302']);
    expect(sql[5]).toContain('COURSE_UPDATE');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('skips the code lock and clash check for a name-only change', async () => {
    scriptTransaction({ rows: [COURSE] }, { rows: [{ ...COURSE, course_name: 'Renamed' }] }, { rows: [] });

    const response = await request(app)
      .patch('/api/courses/12')
      .set('authorization', token())
      .send({ course_name: 'Renamed' });

    expect(response.status).toBe(200);
    expect(statements().some((sql) => sql.includes('pg_advisory_xact_lock'))).toBe(false);
    expect(client.query.mock.calls[2][1]).toEqual(['12', 'Renamed', null]);
  });

  it('returns 409 when another course already uses the code', async () => {
    scriptTransaction({ rows: [] }, { rows: [COURSE] }, { rows: [{ '?column?': 1 }] });

    const response = await request(app)
      .patch('/api/courses/12')
      .set('authorization', token())
      .send({ course_code: 'SWE400' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('COURSE_CODE_ALREADY_EXISTS');
    expect(statements().some((sql) => sql.startsWith('UPDATE'))).toBe(false);
  });

  it('returns 404 when the course does not exist', async () => {
    scriptTransaction({ rows: [] });

    const response = await request(app)
      .patch('/api/courses/12')
      .set('authorization', token())
      .send({ course_name: 'Renamed' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('COURSE_NOT_FOUND');
  });

  it.each([
    [{}],
    [{ course_name: '' }],
    [{ course_code: '   ' }],
    [{ course_code: 'X'.repeat(21) }],
    [{ course_name: 'N'.repeat(201) }],
    [{ course_name: 'Fine', dept_id: '1' }],
    [{ course_code: 301 }],
  ])('rejects the body %j', async (body) => {
    const response = await request(app)
      .patch('/api/courses/12')
      .set('authorization', token())
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(client.query).not.toHaveBeenCalled();
  });

  it('refuses ADMIN principals', async () => {
    const response = await request(app)
      .patch('/api/courses/12')
      .set('authorization', token('ADMIN'))
      .send({ course_name: 'Renamed' });

    expect(response.status).toBe(403);
    expect(client.query).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/courses/:course_id', () => {
  it('deletes the course and its assignments, then audits', async () => {
    scriptTransaction(
      { rows: [COURSE] }, // FOR UPDATE
      { rows: [] }, // no sessions
      { rows: [], rowCount: 2 }, // delete assignments
      { rows: [], rowCount: 1 }, // delete course
      { rows: [] }, // audit
    );

    const response = await request(app).delete('/api/courses/12').set('authorization', token());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ course: COURSE, removed_assignments: 2 });
    const sql = statements();
    expect(sql[3]).toContain('DELETE FROM academic.lecturer_courses');
    expect(sql[4]).toContain('DELETE FROM academic.courses');
    expect(sql[5]).toContain('COURSE_DELETE');
    expect(sql.at(-1)).toBe('COMMIT');
  });

  it('refuses to delete a course that has attendance sessions', async () => {
    scriptTransaction({ rows: [COURSE] }, { rows: [{ '?column?': 1 }] });

    const response = await request(app).delete('/api/courses/12').set('authorization', token());

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('COURSE_HAS_SESSIONS');
    expect(statements().some((sql) => sql.startsWith('DELETE'))).toBe(false);
  });

  it('returns 404 when the course does not exist', async () => {
    scriptTransaction({ rows: [] });

    const response = await request(app).delete('/api/courses/12').set('authorization', token());

    expect(response.status).toBe(404);
  });

  it('rolls back and releases the client when a statement fails', async () => {
    client.query.mockImplementation(async (sql: string) => {
      if (/^(BEGIN|ROLLBACK)$/.test(sql)) return { rows: [] };
      throw new Error('database unavailable');
    });

    const response = await request(app).delete('/api/courses/12').set('authorization', token());

    expect(response.status).toBe(500);
    expect(statements()).toContain('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('refuses lecturers', async () => {
    const response = await request(app).delete('/api/courses/12').set('authorization', token('LECTURER'));
    expect(response.status).toBe(403);
    expect(client.query).not.toHaveBeenCalled();
  });
});
