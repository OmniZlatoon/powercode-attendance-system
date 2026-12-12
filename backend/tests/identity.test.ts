import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/pool', () => ({
  pool: { query: vi.fn() },
}));

import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { createStaffAccessToken, verifyAccessToken } from '../src/services/identity/models/access-token';
import { hashPassword, verifyPassword } from '../src/services/identity/models/password';
import type { StaffRole } from '../src/services/identity/models/identity.model';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const jwtSecret = 'test-secret-with-more-than-thirty-two-bytes';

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
