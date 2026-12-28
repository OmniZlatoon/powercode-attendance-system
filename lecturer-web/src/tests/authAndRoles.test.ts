import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../../../backend/src/services/identity/models/password';
import {
  app,
  decodeTokenPayload,
  hasQueryContainingValue,
  queueQueryRows,
  queryMock,
  resetDatabaseMocks,
  staffToken,
} from './backendTestSupport';

const jwtSecret = 'auth-role-contract-test-secret-with-at-least-32-bytes';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', jwtSecret);
  resetDatabaseMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('staff authentication and role contracts', () => {
  it('rejects student credentials on the staff login channel without issuing a token', async () => {
    const passwordHash = await hashPassword('StudentPass#2026');
    queueQueryRows(
      [],
      [{ matricule_number: 'LMUI-24-STU-0891', password: passwordHash }],
      [],
    );

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@lmui.edu.cm', password: 'StudentPass#2026' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('STUDENT_LOGIN_FORBIDDEN');
    expect(response.body).not.toHaveProperty('access_token');
    expect(hasQueryContainingValue('INSERT INTO audit.security_audit_logs', 'STUDENT_LOGIN')).toBe(true);
  });

  it('documents the requested staff-login route as a distinct protected channel', async () => {
    const passwordHash = await hashPassword('StudentPass#2026');
    queueQueryRows(
      [],
      [{ matricule_number: 'LMUI-24-STU-0891', password: passwordHash }],
      [],
    );

    const response = await request(app)
      .post('/api/auth/staff/login')
      .send({ email: 'student@lmui.edu.cm', password: 'StudentPass#2026' });

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty('access_token');
  });

  it.each(['LECTURER', 'ADMIN', 'SUPER_ADMIN'] as const)(
    'issues a staff JWT with sub and role for %s',
    async (role) => {
      const passwordHash = await hashPassword('StaffPass#2026');
      queueQueryRows(
        [{
          staff_id: '42',
          staff_name: 'Test Staff',
          email: 'staff@lmui.edu.cm',
          password: passwordHash,
          role,
          is_active: true,
        }],
        [],
      );

      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: 'staff@lmui.edu.cm', password: 'StaffPass#2026' });

      expect(response.status).toBe(200);
      expect(response.body.staff).toMatchObject({ staff_id: '42', role });
      expect(response.body.access_token).toEqual(expect.any(String));
      expect(decodeTokenPayload(response.body.access_token)).toMatchObject({
        sub: '42',
        staff_id: '42',
        role,
        principalType: 'STAFF',
      });
    },
  );

  it.each([
    ['/api/departments', 'get'],
    ['/api/courses', 'get'],
    ['/api/staff', 'get'],
  ] as const)('blocks a LECTURER from %s', async (path, method) => {
    if (path === '/api/departments' || path === '/api/courses') {
      queueQueryRows([]);
    }
    const token = staffToken('LECTURER');
    const response = method === 'get'
      ? await request(app).get(path).set('authorization', `Bearer ${token}`)
      : await request(app).post(path).set('authorization', `Bearer ${token}`).send({});

    expect(response.status).toBe(403);
  });

  it('blocks a LECTURER from deleting a biometric device', async () => {
    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${staffToken('LECTURER')}`);

    expect(response.status).toBe(403);
    expect(queryMockWasCalled()).toBe(false);
  });

  it('blocks ADMIN staff creation and role assignment', async () => {
    queueQueryRows([]);
    const token = staffToken('ADMIN', '10');
    const staffResponse = await request(app)
      .post('/api/staff')
      .set('authorization', `Bearer ${token}`)
      .send({
        staff_name: 'Requested Staff',
        email: 'new.staff@lmui.edu.cm',
        password: 'StaffPass#2026',
        role: 'LECTURER',
      });
    const roleResponse = await request(app)
      .patch('/api/staff/42/role')
      .set('authorization', `Bearer ${token}`)
      .send({ role: 'LECTURER' });

    expect(staffResponse.status).toBe(403);
    expect(roleResponse.status).toBe(403);
  });

  it('allows SUPER_ADMIN through protected academic, staff, role, and device routes', async () => {
    const token = staffToken('SUPER_ADMIN', '1');
    queueQueryRows(
      [{ dept_id: '7', dept_name: 'Computing' }],
      [{ course_id: '9', course_name: 'Networks', course_code: 'NET101' }],
      [{
        staff_id: '43',
        staff_name: 'Created Lecturer',
        email: 'created@lmui.edu.cm',
        role: 'LECTURER',
      }],
      [{ id: '12', deleted: true, invalidated_attendance_challenges: 0 }],
    );

    const departmentResponse = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${token}`)
      .send({ dept_name: 'Computing' });
    const courseResponse = await request(app)
      .post('/api/courses')
      .set('authorization', `Bearer ${token}`)
      .send({ course_name: 'Networks', course_code: 'NET101' });
    const staffResponse = await request(app)
      .post('/api/staff')
      .set('authorization', `Bearer ${token}`)
      .send({
        staff_name: 'Created Lecturer',
        email: 'created@lmui.edu.cm',
        password: 'StaffPass#2026',
        role: 'LECTURER',
      });
    const roleResponse = await request(app)
      .patch('/api/staff/43/role')
      .set('authorization', `Bearer ${token}`)
      .send({ role: 'ADMIN' });
    const deviceResponse = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${token}`);

    expect(departmentResponse.status).toBe(201);
    expect(courseResponse.status).toBe(201);
    expect(staffResponse.status).toBe(201);
    expect(roleResponse.status).toBe(200);
    expect(deviceResponse.status).toBe(200);
  });

  it.each([
    ['malformed token', false],
    ['expired token', true],
  ] as const)('returns 401 for a %s', async (_label, isExpired) => {
    const token = isExpired
      ? staffToken('ADMIN', '10', Math.floor(Date.now() / 1000) - 3600)
      : 'not.a.jwt';
    const response = await request(app)
      .get('/api/staff')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
  });
});

function queryMockWasCalled(): boolean {
  return queryMock.mock.calls.length > 0;
}
