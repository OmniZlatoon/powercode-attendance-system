import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn() },
}));

import { pool } from '../../../db/pool';
import {
  assignLecturerToCourse,
  createCourse,
  listCourses,
  removeLecturerFromCourse,
} from '../models/academic.model';

const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  queryMock.mockReset();
});

describe('academic course and assignment models', () => {
  it('lists courses from the academic schema', async () => {
    const rows = [
      { course_id: '12', course_name: 'Software Testing', course_code: 'SWE400' },
    ];
    queryMock.mockResolvedValueOnce({ rows } as never);

    await expect(listCourses()).resolves.toEqual(rows);
    expect(queryMock.mock.calls[0][0]).toContain(
      'FROM academic.courses ORDER BY course_code, course_name',
    );
  });

  it('creates a course atomically with an audit event', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{
        course_id: '12',
        course_name: 'Software Testing',
        course_code: 'SWE400',
      }],
    } as never);

    await expect(createCourse('Software Testing', 'SWE400', '1')).resolves.toEqual({
      course_id: '12',
      course_name: 'Software Testing',
      course_code: 'SWE400',
    });
    expect(queryMock.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
  });

  it('assigns only active lecturers to existing courses', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ staff_id: '21', course_id: '12' }],
    } as never);

    await expect(assignLecturerToCourse('21', '12', '1')).resolves.toEqual({
      staff_id: '21',
      course_id: '12',
    });
    expect(queryMock.mock.calls[0][0]).toContain(
      "role = 'LECTURER'",
    );
    expect(queryMock.mock.calls[0][0]).toContain(
      'FROM academic.courses',
    );
  });

  it('returns false when an assignment does not exist', async () => {
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    await expect(removeLecturerFromCourse('21', '12', '1')).resolves.toBe(false);
  });

  it('returns true when an assignment is removed', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ staff_id: '21', course_id: '12' }],
      rowCount: 1,
    } as never);

    await expect(removeLecturerFromCourse('21', '12', '1')).resolves.toBe(true);
  });
});
