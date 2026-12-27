import type { Request, Response } from 'express';
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { pool } from '../../../db/pool';
import {
  createStaffAccount,
  createStudentAccount,
  deleteStudentAccount as deleteStudentAccountRecord,
  findStudentAdminSummary,
  findStudentByIdentifier,
  findStudentByEmail,
  findStaffByEmail,
  findStudentProfile,
  listStaffAccounts,
  listStudentAccounts,
  recordLoginAudit,
  type StudentProfile,
  type StaffPrincipal,
  type StaffRole,
} from '../models/identity.model';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../models/access-token';
import {
  parseStudentBiometricLoginInput,
  verifyStudentBiometricLoginProof,
} from '../models/student-biometric-login';
import { hashPassword, verifyPassword } from '../models/password';
import { notImplemented } from '../../../middleware/not-implemented.controller';

const staffRoles: readonly StaffRole[] = ['LECTURER', 'ADMIN', 'SUPER_ADMIN'];
const studentLevels = [200, 300, 400, 600] as const;
const MIN_STUDENT_PASSWORD_LENGTH = 12;
const MAX_STUDENT_PASSWORD_LENGTH = 1024;
const MAX_POSTGRES_BIGINT = 9_223_372_036_854_775_807n;
const STUDENT_MATRICULE_PATTERN = /^LMUI-\d{2}-\d{4}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStaffRole(role: string): role is StaffRole {
  return staffRoles.some((staffRole) => staffRole === role);
}

function getStaffPrincipal(value: unknown): StaffPrincipal | null {
  if (
    !isRecord(value) ||
    typeof value.staff_id !== 'string' ||
    typeof value.role !== 'string' ||
    !isStaffRole(value.role)
  ) {
    return null;
  }
  return { staff_id: value.staff_id, role: value.role };
}

function isUniqueViolation(error: unknown): boolean {
  return isRecord(error) && error.code === '23505';
}

function respondError(
  response: Response,
  status: number,
  code: string,
  message: string,
): void {
  response.status(status).json({ error: { code, message } });
}

function isStudentLevel(value: unknown): value is (typeof studentLevels)[number] {
  return studentLevels.some((level) => level === value);
}

function parseDepartmentId(value: unknown): string | null {
  const text =
    typeof value === 'string'
      ? value
      : typeof value === 'number' && Number.isSafeInteger(value)
        ? String(value)
        : null;
  if (!text || !/^[1-9]\d{0,18}$/.test(text)) return null;
  return BigInt(text) <= MAX_POSTGRES_BIGINT ? text : null;
}

function isInvalidStudentDepartment(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'InvalidStudentDepartmentError'
  );
}

function getStudentPrincipal(value: unknown): { matricule_number: string } | null {
  if (
    !isRecord(value) ||
    typeof value.matricule_number !== 'string' ||
    !value.matricule_number
  ) {
    return null;
  }
  return { matricule_number: value.matricule_number };
}

function parseStudentMatricule(value: unknown): string | null {
  if (typeof value !== 'string' || !STUDENT_MATRICULE_PATTERN.test(value)) {
    return null;
  }
  return value.toUpperCase();
}

function parsePaginationValue(
  value: unknown,
  defaultValue: number,
  minimum: number,
  maximum: number,
): number | null {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : null;
}

export async function registerStudent(
  request: Request,
  response: Response,
): Promise<void> {
  const body: unknown = request.body;
  const fields = new Set([
    'fullname',
    'email',
    'password',
    'department_id',
    'level',
  ]);
  if (
    !isRecord(body) ||
    Object.keys(body).some((field) => !fields.has(field))
  ) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'Valid student registration details are required.',
    );
    return;
  }

  const fullname =
    typeof body.fullname === 'string' ? body.fullname.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  const departmentId = parseDepartmentId(body.department_id);
  const level = body.level;

  if (
    !fullname ||
    fullname.length > 150 ||
    !email ||
    email.length > 255 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== 'string' ||
    password.length < MIN_STUDENT_PASSWORD_LENGTH ||
    password.length > MAX_STUDENT_PASSWORD_LENGTH ||
    !departmentId ||
    !isStudentLevel(level)
  ) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'Provide a name, valid university email, password of at least 12 characters, valid department, and supported academic level.',
    );
    return;
  }

  const passwordHash = await hashPassword(password);
  try {
    const student = await createStudentAccount({
      fullname,
      email,
      passwordHash,
      department_id: departmentId,
      level,
    });
    if (!student) {
      respondError(
        response,
        409,
        'STUDENT_ALREADY_EXISTS',
        'A student account with this email already exists.',
      );
      return;
    }

    response.status(201).json({ student });
  } catch (error) {
    if (isInvalidStudentDepartment(error)) {
      respondError(
        response,
        400,
        'INVALID_DEPARTMENT',
        'The selected department does not exist.',
      );
      return;
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'MatriculeCapacityError'
    ) {
      respondError(
        response,
        503,
        'MATRICULE_CAPACITY_EXHAUSTED',
        'Student registration is temporarily unavailable for this year.',
      );
      return;
    }
    throw error;
  }
}

export async function loginStudent(
  request: Request,
  response: Response,
): Promise<void> {
  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    Object.keys(body).some((field) => !['identifier', 'password'].includes(field))
  ) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'Student identifier and password are required.',
    );
    return;
  }

  const identifier =
    typeof body.identifier === 'string' ? body.identifier.trim() : '';
  const password = body.password;
  if (
    !identifier ||
    identifier.length > 255 ||
    typeof password !== 'string' ||
    !password ||
    password.length > MAX_STUDENT_PASSWORD_LENGTH
  ) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'Student identifier and password are required.',
    );
    return;
  }

  const normalizedIdentifier = identifier.includes('@')
    ? identifier.toLowerCase()
    : identifier;
  const student = await findStudentByIdentifier(normalizedIdentifier);
  const passwordMatches = await verifyPassword(password, student?.password);
  if (!student || !passwordMatches) {
    await recordLoginAudit(
      student?.matricule_number ?? 'SYSTEM',
      student ? 'STUDENT' : 'SYSTEM',
      'FAILURE',
      'INVALID_CREDENTIALS',
    );
    respondError(
      response,
      401,
      'INVALID_CREDENTIALS',
      'Student identifier or password is incorrect.',
    );
    return;
  }

  const { token, expiresIn } = createStudentAccessToken(student.matricule_number);
  await recordLoginAudit(
    student.matricule_number,
    'STUDENT',
    'SUCCESS',
    'AUTHENTICATED',
  );
  const { password: _password, ...publicStudent } = student;
  response.status(200).json({
    access_token: token,
    token_type: 'Bearer',
    expires_in: expiresIn,
    student: publicStudent,
  });
}

export async function createStudentBiometricLoginChallenge(
  request: Request,
  response: Response,
): Promise<void> {
  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    Object.keys(body).some((field) => field !== 'matricule_number') ||
    typeof body.matricule_number !== 'string' ||
    !STUDENT_MATRICULE_PATTERN.test(body.matricule_number)
  ) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'A valid student matricule number is required.',
    );
    return;
  }

  const matriculeNumber = body.matricule_number.toUpperCase();
  const challenge = randomBytes(32);
  const challengeId = randomUUID();
  await pool.query(
    `DELETE FROM devices.student_biometric_login_challenges
      WHERE expires_at < now() - interval '1 day'`,
  );
  const registeredDevice = await pool.query<{
    id: string;
  }>(
    `SELECT id::text
       FROM devices.biometric_devices
      WHERE matricule_number = $1
        AND status = 'ACTIVE'
      LIMIT 1`,
    [matriculeNumber],
  );

  let expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  if (registeredDevice.rows[0]) {
    const issued = await pool.query<{ expires_at: Date | string }>(
      `INSERT INTO devices.student_biometric_login_challenges
         (challenge_id, device_id, challenge_hash, expires_at)
       SELECT $1::uuid, id, $2, now() + interval '5 minutes'
         FROM devices.biometric_devices
        WHERE id = $3::bigint
          AND status = 'ACTIVE'
       RETURNING expires_at`,
      [
        challengeId,
        createHash('sha256').update(challenge).digest(),
        registeredDevice.rows[0].id,
      ],
    );
    if (issued.rows[0]) {
      const issuedExpiry = issued.rows[0].expires_at;
      expiresAt =
        issuedExpiry instanceof Date
          ? issuedExpiry
          : new Date(issuedExpiry);
    }
  }

  response
    .set('Cache-Control', 'no-store')
    .status(201)
    .json({
      challenge_id: challengeId,
      challenge: challenge.toString('base64url'),
      expires_at: expiresAt.toISOString(),
    });
}

export async function loginStudentWithBiometrics(
  request: Request,
  response: Response,
): Promise<void> {
  const input = parseStudentBiometricLoginInput(request.body);
  if (!input) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'The biometric sign-in request is invalid.',
    );
    return;
  }

  const challengeBytes = Buffer.from(input.challenge, 'base64url');
  const challengeHash = createHash('sha256').update(challengeBytes).digest();
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;

  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query<{
      challenge_hash: Buffer;
      device_id: string;
      matricule_number: string;
      public_key_pem: string;
      fullname: string;
      email: string;
      department_id: string;
      department_name: string;
      level: StudentProfile['level'];
    }>(
      `SELECT challenge.challenge_hash, device.id::text AS device_id,
              student.matricule_number, device.public_key_pem,
              student.fullname, student.email,
              student.department_id::text AS department_id,
              department.dept_name AS department_name, student.level
         FROM devices.student_biometric_login_challenges AS challenge
         JOIN devices.biometric_devices AS device
           ON device.id = challenge.device_id
         JOIN identity.students AS student
           ON student.matricule_number = device.matricule_number
         JOIN academic.departments AS department
           ON department.dept_id = student.department_id
        WHERE challenge.challenge_id = $1::uuid
          AND student.matricule_number = $2
          AND challenge.expires_at > now()
          AND challenge.consumed_at IS NULL
          AND device.status = 'ACTIVE'
        FOR UPDATE OF challenge, device`,
      [input.challenge_id, input.matricule_number],
    );
    const loginChallenge = result.rows[0];
    if (
      !loginChallenge ||
      loginChallenge.challenge_hash.length !== challengeHash.length ||
      !timingSafeEqual(loginChallenge.challenge_hash, challengeHash)
    ) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      respondError(
        response,
        401,
        'INVALID_CREDENTIALS',
        'Biometric sign-in could not be completed. Use your password or try again.',
      );
      return;
    }

    const consumed = await client.query(
      `UPDATE devices.student_biometric_login_challenges
          SET consumed_at = now()
        WHERE challenge_id = $1::uuid
          AND expires_at > now()
          AND consumed_at IS NULL
        RETURNING challenge_id`,
      [input.challenge_id],
    );
    if (consumed.rows.length !== 1) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      respondError(
        response,
        401,
        'INVALID_CREDENTIALS',
        'Biometric sign-in could not be completed. Use your password or try again.',
      );
      return;
    }

    if (
      !verifyStudentBiometricLoginProof(loginChallenge.public_key_pem, input)
    ) {
      await client.query(
        `INSERT INTO audit.security_audit_logs
           (actor_id, actor_type, device_id, event_type, outcome, reason_code,
            metadata_json)
         VALUES ($1, 'STUDENT', $2::bigint, 'STUDENT_LOGIN', 'FAILURE',
                 'INVALID_BIOMETRIC_PROOF',
                 jsonb_build_object('authentication_method', 'BIOMETRIC_DEVICE_KEY'))`,
        [loginChallenge.matricule_number, loginChallenge.device_id],
      );
      await client.query('COMMIT');
      transactionOpen = false;
      respondError(
        response,
        401,
        'INVALID_CREDENTIALS',
        'Biometric sign-in could not be completed. Use your password or try again.',
      );
      return;
    }

    const { token, expiresIn } = createStudentAccessToken(
      loginChallenge.matricule_number,
    );
    const student: StudentProfile = {
      matricule_number: loginChallenge.matricule_number,
      fullname: loginChallenge.fullname,
      email: loginChallenge.email,
      department_id: loginChallenge.department_id,
      department_name: loginChallenge.department_name,
      level: loginChallenge.level,
    };
    await client.query(
      `INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, device_id, event_type, outcome, reason_code,
          metadata_json)
       VALUES ($1, 'STUDENT', $2::bigint, 'STUDENT_LOGIN', 'SUCCESS',
               'BIOMETRIC_AUTHENTICATED',
               jsonb_build_object('authentication_method', 'BIOMETRIC_DEVICE_KEY'))`,
      [loginChallenge.matricule_number, loginChallenge.device_id],
    );
    await client.query('COMMIT');
    transactionOpen = false;

    response
      .set('Cache-Control', 'no-store')
      .status(200)
      .json({
        access_token: token,
        token_type: 'Bearer',
        expires_in: expiresIn,
        student,
      });
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('Biometric login rollback failed.');
        throw new AggregateError(
          [error, rollbackError],
          'Biometric login failed and could not be rolled back.',
        );
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export async function getStudentProfile(
  _request: Request,
  response: Response,
): Promise<void> {
  const principal = getStudentPrincipal(response.locals.studentPrincipal);
  if (!principal) {
    respondError(
      response,
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid student bearer token is required.',
    );
    return;
  }

  const student = await findStudentProfile(principal.matricule_number);
  if (!student) {
    respondError(
      response,
      401,
      'STUDENT_ACCOUNT_UNAVAILABLE',
      'The student account is no longer available.',
    );
    return;
  }
  response.status(200).json({ student });
}

export async function listStudents(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'SUPER_ADMIN access is required.');
    return;
  }

  const limit = parsePaginationValue(request.query.limit, 50, 1, 100);
  const offset = parsePaginationValue(request.query.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  if (limit === null || offset === null) {
    respondError(response, 400, 'INVALID_PAGINATION', 'Pagination parameters are invalid.');
    return;
  }

  const page = await listStudentAccounts(limit, offset);
  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({
      items: page.items,
      pagination: { limit, offset, has_more: page.has_more },
    });
}

export async function getStudent(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'SUPER_ADMIN access is required.');
    return;
  }

  const matriculeNumber = parseStudentMatricule(request.params.matricule_number);
  if (!matriculeNumber) {
    respondError(response, 400, 'INVALID_MATRICULE', 'The student matricule is invalid.');
    return;
  }

  const student = await findStudentAdminSummary(matriculeNumber);
  if (!student) {
    respondError(response, 404, 'STUDENT_NOT_FOUND', 'The student account was not found.');
    return;
  }
  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ student });
}

export async function deleteStudent(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'SUPER_ADMIN access is required.');
    return;
  }

  const matriculeNumber = parseStudentMatricule(request.params.matricule_number);
  if (!matriculeNumber) {
    respondError(response, 400, 'INVALID_MATRICULE', 'The student matricule is invalid.');
    return;
  }

  const student = await deleteStudentAccountRecord(
    matriculeNumber,
    principal.staff_id,
  );
  if (!student) {
    respondError(response, 404, 'STUDENT_NOT_FOUND', 'The student account was not found.');
    return;
  }
  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ student });
}

export async function loginStaff(request: Request, response: Response): Promise<void> {
  const body: unknown = request.body;
  if (!isRecord(body)) {
    respondError(response, 400, 'INVALID_REQUEST', 'Email and password are required.');
    return;
  }

  const { email, password } = body;
  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    !email.trim() ||
    !password ||
    email.length > 255 ||
    password.length > 1024
  ) {
    respondError(response, 400, 'INVALID_REQUEST', 'Email and password are required.');
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const staff = await findStaffByEmail(normalizedEmail);
  const staffPasswordMatches = await verifyPassword(password, staff?.password);

  if (staff && staffPasswordMatches && !staff.is_active) {
    await recordLoginAudit(staff.staff_id, 'STAFF', 'FAILURE', 'ACCOUNT_DISABLED');
    respondError(response, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    return;
  }

  if (staff && staffPasswordMatches && isStaffRole(staff.role)) {
    const { token, expiresIn } = createStaffAccessToken({
      staff_id: staff.staff_id,
      role: staff.role,
    });
    await recordLoginAudit(staff.staff_id, 'STAFF', 'SUCCESS', 'AUTHENTICATED');
    response.status(200).json({
      access_token: token,
      token_type: 'Bearer',
      expires_in: expiresIn,
      staff: {
        staff_id: staff.staff_id,
        staff_name: staff.staff_name,
        email: staff.email,
        role: staff.role,
      },
    });
    return;
  }

  const student = await findStudentByEmail(normalizedEmail);
  const studentPasswordMatches = await verifyPassword(password, student?.password);
  if (student && studentPasswordMatches) {
    await recordLoginAudit(
      student.matricule_number,
      'STUDENT',
      'FORBIDDEN',
      'STUDENT_STAFF_LOGIN_DENIED',
    );
    respondError(
      response,
      403,
      'STUDENT_LOGIN_FORBIDDEN',
      'Student accounts must sign in through the PowerCode mobile app.',
    );
    return;
  }

  if (staff && staffPasswordMatches) {
    await recordLoginAudit(staff.staff_id, 'STAFF', 'FAILURE', 'INVALID_ROLE');
  } else {
    await recordLoginAudit(
      staff?.staff_id ?? 'SYSTEM',
      staff ? 'STAFF' : 'SYSTEM',
      'FAILURE',
      'INVALID_CREDENTIALS',
    );
  }
  respondError(response, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
}

export async function createStaff(
  request: Request,
  response: Response,
): Promise<void> {
  const creator = getStaffPrincipal(response.locals.staffPrincipal);
  if (!creator) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (creator.role !== 'ADMIN' && creator.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'Only ADMIN or SUPER_ADMIN may create staff accounts.');
    return;
  }

  const body: unknown = request.body;
  if (!isRecord(body)) {
    respondError(response, 400, 'INVALID_REQUEST', 'Staff details are required.');
    return;
  }

  const { staff_name, email, password, role } = body;
  const allowedFields = new Set(['staff_name', 'email', 'password', 'role']);
  if (
    Object.keys(body).some((field) => !allowedFields.has(field)) ||
    typeof staff_name !== 'string' ||
    !staff_name.trim() ||
    staff_name.trim().length > 150 ||
    typeof email !== 'string' ||
    !email.trim() ||
    email.trim().length > 255 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== 'string' ||
    !password ||
    password.length > 1024 ||
    typeof role !== 'string' ||
    !isStaffRole(role)
  ) {
    respondError(response, 400, 'INVALID_REQUEST', 'Valid staff name, email, password, and role are required.');
    return;
  }

  if (creator.role === 'ADMIN' && role !== 'LECTURER') {
    respondError(
      response,
      403,
      'INSUFFICIENT_ROLE',
      'Administrators may create LECTURER accounts only. SUPER_ADMIN is required for other staff roles.',
    );
    return;
  }

  const emailNormalized = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  let created: Awaited<ReturnType<typeof createStaffAccount>>;
  try {
    created = await createStaffAccount({
      staff_name: staff_name.trim(),
      email: emailNormalized,
      passwordHash,
      role,
      createdByStaffId: creator.staff_id,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      respondError(response, 409, 'EMAIL_ALREADY_EXISTS', 'A staff account with this email already exists.');
      return;
    }
    throw error;
  }

  if (!created) {
    respondError(response, 409, 'EMAIL_ALREADY_EXISTS', 'A staff account with this email already exists.');
    return;
  }

  response.status(201).json({ staff: created });
}

/** Lists staff accounts for SUPER_ADMIN, optionally filtered by role. */
export async function listStaff(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'SUPER_ADMIN access is required.');
    return;
  }

  const limit = parsePaginationValue(request.query.limit, 50, 1, 100);
  const offset = parsePaginationValue(request.query.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  if (limit === null || offset === null) {
    respondError(response, 400, 'INVALID_PAGINATION', 'Pagination parameters are invalid.');
    return;
  }
  const roleQuery = request.query.role;
  if (
    roleQuery !== undefined &&
    (typeof roleQuery !== 'string' || !isStaffRole(roleQuery))
  ) {
    respondError(
      response,
      400,
      'INVALID_STAFF_ROLE',
      'role must be LECTURER, ADMIN, or SUPER_ADMIN.',
    );
    return;
  }

  const page = await listStaffAccounts(
    limit,
    offset,
    roleQuery === undefined ? null : (roleQuery as StaffRole),
  );
  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ items: page.items, pagination: { limit, offset, has_more: page.has_more } });
}

export function handleIdentityRequest(
  request: Request,
  response: Response,
): void {
  notImplemented(request, response);
}
