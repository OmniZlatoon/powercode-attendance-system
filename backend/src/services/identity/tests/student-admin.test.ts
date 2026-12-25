import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const superAdminToken = () =>
  createStaffAccessToken({ staff_id: '1', role: 'SUPER_ADMIN' }).token;
const adminToken = () =>
  createStaffAccessToken({ staff_id: '2', role: 'ADMIN' }).token;

beforeEach(() => {
  queryMock.mockReset();
  connectMock.mockReset();
  vi.stubEnv('JWT_SECRET', 'student-admin-test-secret-with-at-least-thirty-two');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('student administration endpoints', () => {
  it.each([
    ['get', '/api/students'],
    ['get', '/api/students/LMUI-26-0001'],
    ['delete', '/api/students/LMUI-26-0001'],
  ] as const)('%s %s requires authentication', async (method, path) => {
    const response =
      method === 'get'
        ? await request(app).get(path)
        : await request(app).delete(path);

    expect(response.status).toBe(401);
    expect(queryMock).not.toHaveBeenCalled();
    expect(connectMock).not.toHaveBeenCalled();
  });

  it.each([
    ['get', '/api/students'],
    ['get', '/api/students/LMUI-26-0001'],
    ['delete', '/api/students/LMUI-26-0001'],
  ] as const)(
    '%s %s is restricted to SUPER_ADMIN',
    async (method, path) => {
      const response =
        method === 'get'
          ? await request(app)
              .get(path)
              .set('authorization', `Bearer ${adminToken()}`)
          : await request(app)
              .delete(path)
              .set('authorization', `Bearer ${adminToken()}`);

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
      expect(queryMock).not.toHaveBeenCalled();
      expect(connectMock).not.toHaveBeenCalled();
    },
  );

  it('lists student summaries with pagination and no credential fields', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          matricule_number: 'LMUI-26-0001',
          fullname: 'Student One',
          email: 'student@example.edu',
          department_id: '1',
          department_name: 'SOFTWARE ENGINEERING',
          level: 300,
          created_at: new Date('2026-01-01T00:00:00.000Z'),
        },
        {
          matricule_number: 'LMUI-26-0002',
          fullname: 'Student Two',
          email: 'student2@example.edu',
          department_id: '1',
          department_name: 'SOFTWARE ENGINEERING',
          level: 300,
          created_at: new Date('2026-01-02T00:00:00.000Z'),
        },
      ],
    } as never);

    const response = await request(app)
      .get('/api/students?limit=1&offset=0')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      matricule_number: 'LMUI-26-0001',
      fullname: 'Student One',
      department_name: 'SOFTWARE ENGINEERING',
    });
    expect(response.body.items[0]).not.toHaveProperty('password');
    expect(response.body.items[0]).not.toHaveProperty('password_hash');
    expect(response.body.pagination).toEqual({
      limit: 1,
      offset: 0,
      has_more: true,
    });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(queryMock.mock.calls[0][1]).toEqual([2, 0]);
  });

  it('rejects invalid pagination before querying the database', async () => {
    const response = await request(app)
      .get('/api/students?limit=101')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_PAGINATION');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('gets one student by normalized matricule without returning credentials', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          matricule_number: 'LMUI-26-0001',
          fullname: 'Student One',
          email: 'student@example.edu',
          department_id: '1',
          department_name: 'SOFTWARE ENGINEERING',
          level: 300,
          created_at: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    } as never);

    const response = await request(app)
      .get('/api/students/lmui-26-0001')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.student.matricule_number).toBe('LMUI-26-0001');
    expect(response.body.student).not.toHaveProperty('password');
    expect(queryMock.mock.calls[0][1]).toEqual(['LMUI-26-0001']);
  });

  it('deletes account-linked operational data and writes an immutable audit event atomically', async () => {
    const clientQuery = vi.fn(async (sql: string, _parameters?: unknown[]) => {
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) {
        return { rows: [], rowCount: null };
      }
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ matricule_number: 'LMUI-26-0001' }], rowCount: 1 };
      }
      if (sql.includes('SELECT id::text AS id')) {
        return { rows: [{ id: '31' }], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM attendance.attendance_records')) {
        return { rows: [], rowCount: 2 };
      }
      if (sql.includes('DELETE FROM attendance.authentication_challenges')) {
        return { rows: [], rowCount: 3 };
      }
      if (sql.includes('DELETE FROM devices.device_enrollment_challenges')) {
        return { rows: [], rowCount: 4 };
      }
      if (sql.includes('DELETE FROM devices.student_biometric_login_challenges')) {
        return { rows: [], rowCount: 5 };
      }
      if (sql.includes('DELETE FROM devices.biometric_devices')) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM identity.students')) {
        return { rows: [{ matricule_number: 'LMUI-26-0001' }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit.security_audit_logs')) {
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected student deletion query: ${sql}`);
    });
    const release = vi.fn();
    connectMock.mockResolvedValueOnce({ query: clientQuery, release } as never);

    const response = await request(app)
      .delete('/api/students/LMUI-26-0001')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.student).toEqual({
      matricule_number: 'LMUI-26-0001',
      deleted: true,
      deleted_records: {
        devices: 1,
        enrollment_challenges: 4,
        biometric_login_challenges: 5,
        attendance_challenges: 3,
        attendance_records: 2,
      },
    });
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('FOR UPDATE'),
      expect.stringContaining('SELECT id::text AS id'),
      expect.stringContaining('DELETE FROM attendance.attendance_records'),
      expect.stringContaining('DELETE FROM attendance.authentication_challenges'),
      expect.stringContaining('DELETE FROM devices.device_enrollment_challenges'),
      expect.stringContaining('DELETE FROM devices.student_biometric_login_challenges'),
      expect.stringContaining('DELETE FROM devices.biometric_devices'),
      expect.stringContaining('DELETE FROM identity.students'),
      expect.stringContaining('INSERT INTO audit.security_audit_logs'),
      'COMMIT',
    ]);
    expect(clientQuery.mock.calls[9][1]).toEqual([
      '1',
      'LMUI-26-0001',
      '["31"]',
      JSON.stringify({
        devices: 1,
        enrollment_challenges: 4,
        biometric_login_challenges: 5,
        attendance_challenges: 3,
        attendance_records: 2,
      }),
    ]);
    expect(release).toHaveBeenCalledOnce();
  });

  it('does not query for a malformed matricule', async () => {
    const response = await request(app)
      .delete('/api/students/not-a-matricule')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_MATRICULE');
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('returns not found without deleting records for an unknown matricule', async () => {
    const clientQuery = vi.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: null };
      }
      if (sql.includes('FOR UPDATE')) {
        return { rows: [], rowCount: 0 };
      }
      throw new Error(`Unexpected student deletion query: ${sql}`);
    });
    const release = vi.fn();
    connectMock.mockResolvedValueOnce({ query: clientQuery, release } as never);

    const response = await request(app)
      .delete('/api/students/LMUI-26-0001')
      .set('authorization', `Bearer ${superAdminToken()}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('STUDENT_NOT_FOUND');
    expect(clientQuery.mock.calls.map(([sql]) => sql)).toEqual([
      'BEGIN',
      expect.stringContaining('FOR UPDATE'),
      'ROLLBACK',
    ]);
    expect(release).toHaveBeenCalledOnce();
  });
});
