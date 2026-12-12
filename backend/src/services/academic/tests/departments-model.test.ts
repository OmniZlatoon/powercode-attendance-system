import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn() },
}));

import { pool } from '../../../db/pool';
import { createDepartment, listDepartments } from '../models/academic.model';

const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  queryMock.mockReset();
});

describe('academic department model', () => {
  it('requests department IDs and names from the academic schema', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        { dept_id: '7', dept_name: 'Software Engineering' },
        { dept_id: '3', dept_name: 'Computer Science' },
      ],
    } as never);

    const departments = await listDepartments();

    expect(departments).toEqual([
      { dept_id: '7', dept_name: 'Software Engineering' },
      { dept_id: '3', dept_name: 'Computer Science' },
    ]);
    expect(queryMock).toHaveBeenCalledWith(
      'SELECT dept_id, dept_name FROM academic.departments ORDER BY dept_name',
    );
  });

  it('returns exactly the rows supplied by PostgreSQL', async () => {
    const rows = [
      { dept_id: '1', dept_name: 'Engineering' },
      { dept_id: '2', dept_name: 'Law' },
    ];
    queryMock.mockResolvedValueOnce({ rows } as never);

    await expect(listDepartments()).resolves.toEqual(rows);
  });

  it('allows database errors to reach the Express error handler', async () => {
    const databaseError = new Error('PostgreSQL unavailable');
    queryMock.mockRejectedValueOnce(databaseError);

    await expect(listDepartments()).rejects.toBe(databaseError);
  });

  it('creates a department atomically with an audit event', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ dept_id: '9', dept_name: 'Computer Science' }],
    } as never);

    await expect(createDepartment('Computer Science', '1')).resolves.toEqual({
      dept_id: '9',
      dept_name: 'Computer Science',
    });
    expect(queryMock.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
  });
});
