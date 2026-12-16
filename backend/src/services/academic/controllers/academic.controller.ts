import type { Request, Response } from 'express';
import type { StaffRole } from '../../identity/models/identity.model';
import {
  assignLecturerToCourse,
  createCourse,
  createDepartment,
  listCourses,
  listDepartments,
  removeLecturerFromCourse,
} from '../models/academic.model';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStaffRole(role: unknown): role is StaffRole {
  return role === 'LECTURER' || role === 'ADMIN' || role === 'SUPER_ADMIN';
}

function getStaffPrincipal(value: unknown): { staff_id: string; role: StaffRole } | null {
  if (
    isRecord(value) &&
    typeof value.staff_id === 'string' &&
    isStaffRole(value.role)
  ) {
    return { staff_id: value.staff_id, role: value.role };
  }
  return null;
}

function respondError(
  response: Response,
  status: number,
  code: string,
  message: string,
): void {
  response.status(status).json({ error: { code, message } });
}

function isUniqueViolation(error: unknown): boolean {
  return isRecord(error) && error.code === '23505';
}

export async function getDepartments(
  _request: Request,
  response: Response,
): Promise<void> {
  response.status(200).json({ data: await listDepartments() });
}

export async function createDepartmentController(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'ADMIN' && principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'Only ADMIN or SUPER_ADMIN may create departments.');
    return;
  }

  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    Object.keys(body).some((field) => field !== 'dept_name') ||
    typeof body.dept_name !== 'string' ||
    !body.dept_name.trim() ||
    body.dept_name.trim().length > 150 ||
    /[\u0000-\u001f\u007f]/.test(body.dept_name.trim())
  ) {
    respondError(response, 400, 'INVALID_REQUEST', 'A valid department name is required.');
    return;
  }

  try {
    const department = await createDepartment(
      body.dept_name.trim(),
      principal.staff_id,
    );
    if (!department) {
      respondError(response, 409, 'DEPARTMENT_ALREADY_EXISTS', 'A department with this name already exists.');
      return;
    }
    response.status(201).json({ data: department });
  } catch (error) {
    if (isUniqueViolation(error)) {
      respondError(response, 409, 'DEPARTMENT_ALREADY_EXISTS', 'A department with this name already exists.');
      return;
    }
    throw error;
  }
}

export async function getCourses(
  _request: Request,
  response: Response,
): Promise<void> {
  response.status(200).json({ data: await listCourses() });
}

export async function createCourseController(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'Only SUPER_ADMIN may create courses.');
    return;
  }

  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    Object.keys(body).some((field) => !['course_name', 'course_code'].includes(field)) ||
    typeof body.course_name !== 'string' ||
    !body.course_name.trim() ||
    body.course_name.trim().length > 200 ||
    typeof body.course_code !== 'string' ||
    !body.course_code.trim() ||
    body.course_code.trim().length > 20
  ) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'Valid course name and course code are required.',
    );
    return;
  }

  const courseCode = body.course_code.trim().toUpperCase();
  try {
    const course = await createCourse(
      body.course_name.trim(),
      courseCode,
      principal.staff_id,
    );
    if (!course) {
      respondError(response, 409, 'COURSE_CODE_ALREADY_EXISTS', 'A course with this code already exists.');
      return;
    }
    response.status(201).json({ course });
  } catch (error) {
    if (isUniqueViolation(error)) {
      respondError(response, 409, 'COURSE_CODE_ALREADY_EXISTS', 'A course with this code already exists.');
      return;
    }
    throw error;
  }
}

export async function assignLecturerController(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'Only SUPER_ADMIN may assign lecturers.');
    return;
  }

  const staff_id =
    typeof request.params.staff_id === 'string' ? request.params.staff_id : '';
  const course_id =
    typeof request.params.course_id === 'string' ? request.params.course_id : '';
  if (!/^\d+$/.test(staff_id) || !/^\d+$/.test(course_id)) {
    respondError(response, 400, 'INVALID_REQUEST', 'Valid lecturer and course IDs are required.');
    return;
  }

  const assignment = await assignLecturerToCourse(
    staff_id,
    course_id,
    principal.staff_id,
  );
  if (!assignment) {
    respondError(
      response,
      404,
      'LECTURER_OR_COURSE_NOT_FOUND',
      'The lecturer or course was not found, or the staff member is not an active lecturer.',
    );
    return;
  }
  response.status(201).json({ assignment });
}

export async function removeLecturerController(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', 'Only SUPER_ADMIN may remove lecturer assignments.');
    return;
  }

  const staff_id =
    typeof request.params.staff_id === 'string' ? request.params.staff_id : '';
  const course_id =
    typeof request.params.course_id === 'string' ? request.params.course_id : '';
  if (!/^\d+$/.test(staff_id) || !/^\d+$/.test(course_id)) {
    respondError(response, 400, 'INVALID_REQUEST', 'Valid lecturer and course IDs are required.');
    return;
  }

  const removed = await removeLecturerFromCourse(
    staff_id,
    course_id,
    principal.staff_id,
  );
  if (!removed) {
    respondError(response, 404, 'ASSIGNMENT_NOT_FOUND', 'The lecturer-course assignment was not found.');
    return;
  }
  response.status(200).json({
    assignment: { staff_id, course_id },
  });
}
