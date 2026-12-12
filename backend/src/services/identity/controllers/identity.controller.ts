import type { Request, Response } from 'express';
import {
  createStaffAccount,
  findStaffByEmail,
  findStudentByEmail,
  recordLoginAudit,
  type StaffPrincipal,
  type StaffRole,
} from '../models/identity.model';
import { createStaffAccessToken } from '../models/access-token';
import { hashPassword, verifyPassword } from '../models/password';
import { notImplemented } from '../../../middleware/not-implemented.controller';

const staffRoles: readonly StaffRole[] = ['LECTURER', 'ADMIN', 'SUPER_ADMIN'];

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

export function handleIdentityRequest(
  request: Request,
  response: Response,
): void {
  notImplemented(request, response);
}
