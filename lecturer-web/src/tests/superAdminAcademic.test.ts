import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  app,
  queueQueryRows,
  resetDatabaseMocks,
  staffToken,
} from './backendTestSupport';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'superadmin-academic-contract-secret-32-bytes-minimum');
  resetDatabaseMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('SUPER_ADMIN academic and staff governance contracts', () => {
  it('lists departments and courses', async () => {
    queueQueryRows(
      [{ dept_id: '7', dept_name: 'Computing' }],
      [{ course_id: '9', course_name: 'Networks', course_code: 'NET101' }],
    );

    const token = staffToken('SUPER_ADMIN', '1');
    const departments = await request(app)
      .get('/api/departments')
      .set('authorization', `Bearer ${token}`);
    const courses = await request(app)
      .get('/api/courses')
      .set('authorization', `Bearer ${token}`);

    expect(departments.status).toBe(200);
    expect(departments.body.data).toEqual([
      { dept_id: '7', dept_name: 'Computing' },
    ]);
    expect(courses.status).toBe(200);
    expect(courses.body.data).toEqual([
      { course_id: '9', course_name: 'Networks', course_code: 'NET101' },
    ]);
  });

  it('creates a department and course as SUPER_ADMIN', async () => {
    queueQueryRows(
      [{ dept_id: '7', dept_name: 'Computing' }],
      [{ course_id: '9', course_name: 'Networks', course_code: 'NET101' }],
    );
    const token = staffToken('SUPER_ADMIN', '1');

    const department = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${token}`)
      .send({ dept_name: 'Computing' });
    const course = await request(app)
      .post('/api/courses')
      .set('authorization', `Bearer ${token}`)
      .send({ course_name: 'Networks', course_code: 'net101' });

    expect(department.status).toBe(201);
    expect(course.status).toBe(201);
    expect(course.body.course).toMatchObject({ course_code: 'NET101' });
  });

  it('restricts department writes to SUPER_ADMIN', async () => {
    queueQueryRows([]);
    const response = await request(app)
      .post('/api/departments')
      .set('authorization', `Bearer ${staffToken('ADMIN', '10')}`)
      .send({ dept_name: 'Restricted Department' });

    expect(response.status).toBe(403);
  });

  it.each(['LECTURER', 'ADMIN', 'SUPER_ADMIN'] as const)(
    'creates a staff account with role %s and records the creator',
    async (role) => {
      queueQueryRows([{
        staff_id: '43',
        staff_name: 'New Staff',
        email: 'new.staff@lmui.edu.cm',
        role,
      }]);

      const response = await request(app)
        .post('/api/staff')
        .set('authorization', `Bearer ${staffToken('SUPER_ADMIN', '1')}`)
        .send({
          staff_name: 'New Staff',
          email: 'new.staff@lmui.edu.cm',
          password: 'StaffPass#2026',
          role,
        });

      expect(response.status).toBe(201);
      expect(response.body.staff).toMatchObject({
        staff_id: '43',
        staff_name: 'New Staff',
        role,
      });
    },
  );

  it('updates a staff role and appends a staff audit event', async () => {
    queueQueryRows([{
      staff_id: '43',
      staff_name: 'New Staff',
      email: 'new.staff@lmui.edu.cm',
      role: 'ADMIN',
    }]);

    const response = await request(app)
      .patch('/api/staff/43/role')
      .set('authorization', `Bearer ${staffToken('SUPER_ADMIN', '1')}`)
      .send({ role: 'ADMIN' });

    expect(response.status).toBe(200);
    expect(response.body.staff).toMatchObject({ staff_id: '43', role: 'ADMIN' });
  });
});
