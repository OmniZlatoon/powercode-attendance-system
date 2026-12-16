import { createHmac } from 'node:crypto';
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
  verifyAccessToken,
} from '../src/services/identity/models/access-token';
import { hashPassword, verifyPassword } from '../src/services/identity/models/password';
import type { StaffRole } from '../src/services/identity/models/identity.model';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const jwtSecret = 'test-secret-with-more-than-thirty-two-bytes';
const currentYearMatricule = `LMUI-${String(
  new Date().getUTCFullYear() % 100,
).padStart(2, '0')}-0001`;

function queueRows(rows: unknown[]): void {
  queryMock.mockResolvedValueOnce({ rows } as never);
}

function signStudentToken(matriculeNumber: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
    'base64url',
  );
  const payload = Buffer.from(
    JSON.stringify({
      sub: matriculeNumber,
      matricule_number: matriculeNumber,
      principalType: 'STUDENT',
      role: 'STUDENT',
      iss: 'powercode-attendance-api',
      aud: 'powercode-api',
      iat: now,
      exp: now + 900,
    }),
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const signature = createHmac('sha256', jwtSecret)
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${signature}`;
}

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', jwtSecret);
  queryMock.mockReset();
  connectMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('staff authentication', () => {
  it('documents the selected Trello login route as implemented', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/auth/login'].post).toMatchObject({
      operationId: 'loginStaff',
      'x-implementation-status': 'implemented',
      responses: {
        '200': expect.any(Object),
        '401': expect.any(Object),
        '403': expect.any(Object),
      },
    });
    expect(response.body.paths).not.toHaveProperty('/auth/staff/login');
    expect(response.body.paths['/staff'].post).toMatchObject({
      operationId: 'createStaff',
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
  });

  it.each<StaffRole>(['LECTURER', 'ADMIN', 'SUPER_ADMIN'])(
    'issues a staff token for an active %s account',
    async (role) => {
      const passwordHash = await hashPassword('correct password');
      queueRows([
        {
          staff_id: '42',
          staff_name: 'Staff Member',
          email: 'staff@example.edu',
          password: passwordHash,
          role,
          is_active: true,
        },
      ]);
      queueRows([]);

      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: ' STAFF@Example.edu ', password: 'correct password' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        token_type: 'Bearer',
        expires_in: 900,
        staff: {
          staff_id: '42',
          staff_name: 'Staff Member',
          email: 'staff@example.edu',
          role,
        },
      });
      expect(response.body.staff).not.toHaveProperty('password');
      expect(verifyAccessToken(response.body.access_token)).toMatchObject({
        principalType: 'STAFF',
        staff_id: '42',
        role,
      });
      expect(queryMock).toHaveBeenCalledTimes(2);
      expect(queryMock.mock.calls[1][0]).toContain('audit.security_audit_logs');
    },
  );

  it('rejects valid student credentials with 403 and directs them to mobile', async () => {
    const passwordHash = await hashPassword('student password');
    queueRows([]);
    queueRows([{ matricule_number: 'STU-001', password: passwordHash }]);
    queueRows([]);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@example.edu', password: 'student password' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('STUDENT_LOGIN_FORBIDDEN');
    expect(response.body.error.message).toContain('mobile app');
    expect(response.body).not.toHaveProperty('access_token');
  });

  it('uses the same 401 response for unknown accounts and incorrect passwords', async () => {
    queueRows([]);
    queueRows([]);
    queueRows([]);
    const unknownAccount = await request(app)
      .post('/api/auth/login')
      .send({ email: 'unknown@example.edu', password: 'wrong password' });

    const passwordHash = await hashPassword('actual password');
    queueRows([
      {
        staff_id: '43',
        staff_name: 'Another Member',
        email: 'staff2@example.edu',
        password: passwordHash,
        role: 'LECTURER',
        is_active: true,
      },
    ]);
    queueRows([]);
    queueRows([]);
    const incorrectPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff2@example.edu', password: 'wrong password' });

    expect(unknownAccount.status).toBe(401);
    expect(incorrectPassword.status).toBe(401);
    expect(unknownAccount.body).toEqual(incorrectPassword.body);
    expect(unknownAccount.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects malformed login bodies before querying the database', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'staff@example.edu' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(queryMock).not.toHaveBeenCalled();
  });
});

describe('staff route guard', () => {
  it('requires a bearer token before accessing protected staff management routes', async () => {
    const response = await request(app).get('/api/staff');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('rejects student tokens with 403 and disallows non-super-admin staff from staff management', async () => {
    const studentResponse = await request(app)
      .get('/api/staff')
      .set('authorization', `Bearer ${signStudentToken('STU-002')}`);
    const lecturerToken = createStaffAccessToken({
      staff_id: '44',
      role: 'LECTURER',
    }).token;
    const lecturerResponse = await request(app)
      .get('/api/staff')
      .set('authorization', `Bearer ${lecturerToken}`);

    expect(studentResponse.status).toBe(403);
    expect(studentResponse.body.error.code).toBe('STAFF_ACCESS_REQUIRED');
    expect(lecturerResponse.status).toBe(403);
    expect(lecturerResponse.body.error.code).toBe('INSUFFICIENT_ROLE');
  });
});

describe('staff account creation RBAC', () => {
  const staffDetails = {
    staff_name: 'New Lecturer',
    email: 'new.lecturer@example.edu',
    password: 'temporary staff password',
  };

  it('allows ADMIN to create a LECTURER account with a hash and audit record', async () => {
    queueRows([
      {
        staff_id: '51',
        staff_name: staffDetails.staff_name,
        email: staffDetails.email,
        role: 'LECTURER',
      },
    ]);
    const adminToken = createStaffAccessToken({
      staff_id: '10',
      role: 'ADMIN',
    }).token;

    const response = await request(app)
      .post('/api/staff')
      .set('authorization', `Bearer ${adminToken}`)
      .send({ ...staffDetails, role: 'LECTURER' });

    expect(response.status).toBe(201);
    expect(response.body.staff).toEqual({
      staff_id: '51',
      staff_name: staffDetails.staff_name,
      email: staffDetails.email,
      role: 'LECTURER',
    });
    expect(response.body.staff).not.toHaveProperty('password');
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(queryMock.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
    const queryValues = queryMock.mock.calls[0][1] as unknown[];
    expect(queryValues[0]).toBe(staffDetails.email);
    expect(queryValues[3]).toBe('LECTURER');
    expect(queryValues[4]).toBe('10');
    expect(await verifyPassword(staffDetails.password, String(queryValues[2]))).toBe(true);
  });

  describe('student registration and authentication', () => {
      const registration = {
        fullname: 'Student Example',
        email: 'STUDENT@example.edu',
        password: 'a long test-only password',
        department_id: '4',
        level: 300,
      };

      function createClient(query: ReturnType<typeof vi.fn>) {
        const release = vi.fn();
        connectMock.mockResolvedValue({ query, release } as never);
        return release;
      }

      it('creates a student with a generated matricule and never returns a token or password', async () => {
        const clientQuery = vi.fn();
        clientQuery
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [{ last_number: 1 }] })
          .mockResolvedValueOnce({
            rows: [
              {
                matricule_number: currentYearMatricule,
                fullname: 'Student Example',
                email: 'student@example.edu',
                department_id: '4',
                level: 300,
              },
            ],
          })
          .mockResolvedValueOnce({ rows: [{ department_name: 'Computer Science' }] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [] });
        const release = createClient(clientQuery);

        const response = await request(app)
          .post('/api/auth/student/register')
          .send(registration);

        expect(response.status).toBe(201);
        expect(response.body.student).toEqual({
          matricule_number: currentYearMatricule,
          fullname: 'Student Example',
          email: 'student@example.edu',
          department_id: '4',
          department_name: 'Computer Science',
          level: 300,
        });
        expect(response.body).not.toHaveProperty('access_token');
        expect(JSON.stringify(response.body)).not.toContain(registration.password);
        expect(clientQuery.mock.calls[0][0]).toBe('BEGIN');
        expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('COMMIT');
        expect(clientQuery.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO identity.students'))?.[1]).toEqual([
          currentYearMatricule,
          'Student Example',
          'student@example.edu',
          expect.stringMatching(/^scrypt\$16384\$8\$1\$/),
          '4',
          300,
        ]);
        expect(release).toHaveBeenCalledOnce();
      });

      it('rejects unsupported levels and client-selected matricules before database access', async () => {
        const response = await request(app)
          .post('/api/auth/student/register')
          .send({ ...registration, level: 500, matricule_number: 'CLIENT-CHOSEN' });

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('INVALID_REQUEST');
        expect(connectMock).not.toHaveBeenCalled();
      });

      it('returns a conflict for a duplicate email without allocating a matricule', async () => {
        const clientQuery = vi
          .fn()
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [{ matricule_number: currentYearMatricule }] })
          .mockResolvedValueOnce({ rows: [] });
        createClient(clientQuery);

        const response = await request(app)
          .post('/api/auth/student/register')
          .send(registration);

        expect(response.status).toBe(409);
        expect(response.body.error.code).toBe('STUDENT_ALREADY_EXISTS');
        expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
        expect(clientQuery.mock.calls.some(([sql]) => String(sql).includes('student_matricule_counters'))).toBe(
          false,
        );
      });

      it('maps an invalid department foreign key to a safe client error and rolls back', async () => {
        const clientQuery = vi
          .fn()
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [] })
          .mockResolvedValueOnce({ rows: [{ last_number: 2 }] })
          .mockRejectedValueOnce({ code: '23503' })
          .mockResolvedValueOnce({ rows: [] });
        createClient(clientQuery);

        const response = await request(app)
          .post('/api/auth/student/register')
          .send(registration);

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('INVALID_DEPARTMENT');
        expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
      });

      it.each(['student@example.edu', currentYearMatricule])(
        'authenticates with a matricule or email identifier (%s)',
        async (identifier) => {
          const passwordHash = await hashPassword(registration.password);
          queueRows([
            {
              matricule_number: currentYearMatricule,
              fullname: 'Student Example',
              email: 'student@example.edu',
              password: passwordHash,
              department_id: '4',
              department_name: 'Computer Science',
              level: 300,
            },
          ]);
          queueRows([]);

          const response = await request(app)
            .post('/api/auth/student/login')
            .send({ identifier, password: registration.password });

          expect(response.status).toBe(200);
          expect(response.body).toMatchObject({
            token_type: 'Bearer',
            expires_in: 900,
            student: {
              matricule_number: currentYearMatricule,
              fullname: 'Student Example',
              department_name: 'Computer Science',
              level: 300,
            },
          });
          expect(response.body.student).not.toHaveProperty('password');
          expect(verifyAccessToken(response.body.access_token)).toMatchObject({
            principalType: 'STUDENT',
            matricule_number: currentYearMatricule,
            role: 'STUDENT',
          });
          expect(queryMock.mock.calls[1][1]?.[2]).toBe('STUDENT_LOGIN');
        },
      );

      it('returns one generic 401 for an unknown identifier and an incorrect password', async () => {
        queueRows([]);
        queueRows([]);
        const unknown = await request(app)
          .post('/api/auth/student/login')
          .send({ identifier: 'unknown@example.edu', password: 'incorrect password' });

        const passwordHash = await hashPassword(registration.password);
        queueRows([
          {
            matricule_number: currentYearMatricule,
            fullname: 'Student Example',
            email: 'student@example.edu',
            password: passwordHash,
            department_id: '4',
            department_name: 'Computer Science',
            level: 300,
          },
        ]);
        queueRows([]);
        const incorrect = await request(app)
          .post('/api/auth/student/login')
          .send({ identifier: 'student@example.edu', password: 'incorrect password' });

        expect(unknown.status).toBe(401);
        expect(incorrect.status).toBe(401);
        expect(unknown.body).toEqual(incorrect.body);
        expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
      });

      it('protects the profile endpoint and returns no password hash', async () => {
        const missing = await request(app).get('/api/auth/student/me');
        const staffToken = createStaffAccessToken({ staff_id: '42', role: 'LECTURER' }).token;
        const staff = await request(app)
          .get('/api/auth/student/me')
          .set('authorization', `Bearer ${staffToken}`);
        queueRows([
          {
            matricule_number: currentYearMatricule,
            fullname: 'Student Example',
            email: 'student@example.edu',
            department_id: '4',
            department_name: 'Computer Science',
            level: 300,
          },
        ]);
        const student = await request(app)
          .get('/api/auth/student/me')
          .set('authorization', `Bearer ${createStudentAccessToken(currentYearMatricule).token}`);

        expect(missing.status).toBe(401);
        expect(staff.status).toBe(403);
        expect(student.status).toBe(200);
        expect(student.body.student.matricule_number).toBe(currentYearMatricule);
        expect(student.body.student).not.toHaveProperty('password');
      });

      it('documents all student auth operations as implemented', async () => {
        const response = await request(app).get('/api/openapi.json');

        expect(response.status).toBe(200);
        expect(response.body.paths['/auth/student/register'].post).toMatchObject({
          'x-implementation-status': 'implemented',
          responses: { '201': expect.any(Object), '409': expect.any(Object) },
        });
        expect(response.body.paths['/auth/student/login'].post).toMatchObject({
          'x-implementation-status': 'implemented',
          'x-required-access': 'PUBLIC',
        });
        expect(response.body.paths['/auth/student/me'].get).toMatchObject({
          'x-implementation-status': 'implemented',
          'x-required-access': 'STUDENT',
        });
      });
  });

  it.each(['ADMIN', 'SUPER_ADMIN'])(
    'does not allow ADMIN to create a %s account',
    async (role) => {
      const adminToken = createStaffAccessToken({
        staff_id: '10',
        role: 'ADMIN',
      }).token;

      const response = await request(app)
        .post('/api/staff')
        .set('authorization', `Bearer ${adminToken}`)
        .send({ ...staffDetails, role });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
      expect(queryMock).not.toHaveBeenCalled();
    },
  );

  it('blocks lecturers from creating staff accounts', async () => {
    const lecturerToken = createStaffAccessToken({
      staff_id: '11',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .post('/api/staff')
      .set('authorization', `Bearer ${lecturerToken}`)
      .send({ ...staffDetails, role: 'LECTURER' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('allows SUPER_ADMIN to create an ADMIN account', async () => {
    queueRows([
      {
        staff_id: '52',
        staff_name: 'New Administrator',
        email: 'new.admin@example.edu',
        role: 'ADMIN',
      },
    ]);
    const superAdminToken = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;

    const response = await request(app)
      .post('/api/staff')
      .set('authorization', `Bearer ${superAdminToken}`)
      .send({
        staff_name: 'New Administrator',
        email: 'new.admin@example.edu',
        password: 'temporary staff password',
        role: 'ADMIN',
      });

    expect(response.status).toBe(201);
    expect(response.body.staff.role).toBe('ADMIN');
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it('returns 409 when an account email already exists', async () => {
    queueRows([]);
    const superAdminToken = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;

    const response = await request(app)
      .post('/api/staff')
      .set('authorization', `Bearer ${superAdminToken}`)
      .send({ ...staffDetails, role: 'LECTURER' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });
});
