import type { Request, Response } from 'express';
import type { StaffRole } from '../../identity/models/identity.model';
import {
  assignLecturerToCourse,
  createCourse,
  createDepartment,
  deleteCourse,
  findLecturerAssignment,
  getCourseDetail,
  listCourseLecturers,
  listCourses,
  listDepartments,
  removeLecturerFromCourse,
  updateCourse,
  type CourseUpdate,
} from '../models/academic.model';

const DECIMAL_ID = /^[1-9]\d{0,18}$/;

/** Parses the `course_id` path parameter, or null when it is not a valid ID. */
function parseCourseId(request: Request): string | null {
  const value = request.params.course_id;
  return typeof value === 'string' && DECIMAL_ID.test(value) ? value : null;
}

/**
 * Validates a partial course update. At least one field is required, no other
 * field is accepted, and the code is normalized to upper case like creation.
 */
function parseCourseUpdate(body: unknown): CourseUpdate | null {
  if (!isRecord(body)) return null;
  const keys = Object.keys(body);
  if (
    keys.length === 0 ||
    keys.some((field) => !['course_name', 'course_code'].includes(field))
  ) {
    return null;
  }
  const update: CourseUpdate = {};
  if ('course_name' in body) {
    if (
      typeof body.course_name !== 'string' ||
      !body.course_name.trim() ||
      body.course_name.trim().length > 200
    ) {
      return null;
    }
    update.course_name = body.course_name.trim();
  }
  if ('course_code' in body) {
    if (
      typeof body.course_code !== 'string' ||
      !body.course_code.trim() ||
      body.course_code.trim().length > 20
    ) {
      return null;
    }
    update.course_code = body.course_code.trim().toUpperCase();
  }
  return update;
}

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
  if (assignment) {
    response.status(201).json({ assignment });
    return;
  }
  // Nothing was inserted: either the assignment already exists (repeat
  // requests are safe) or the lecturer/course is missing or ineligible.
  const existing = await findLecturerAssignment(staff_id, course_id);
  if (existing) {
    response.status(200).json({ assignment: existing });
    return;
  }
  respondError(
    response,
    404,
    'LECTURER_OR_COURSE_NOT_FOUND',
    'The lecturer or course was not found, or the staff member is not an active lecturer.',
  );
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

function requireSuperAdmin(response: Response, action: string): { staff_id: string } | null {
  const principal = getStaffPrincipal(response.locals.staffPrincipal);
  if (!principal) {
    respondError(response, 401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
    return null;
  }
  if (principal.role !== 'SUPER_ADMIN') {
    respondError(response, 403, 'INSUFFICIENT_ROLE', `Only SUPER_ADMIN may ${action}.`);
    return null;
  }
  return principal;
}

function courseNotFound(response: Response): void {
  respondError(response, 404, 'COURSE_NOT_FOUND', 'The course was not found.');
}

function invalidCourseId(response: Response): void {
  respondError(response, 400, 'INVALID_COURSE_ID', 'A valid course ID is required.');
}

/** Returns one course with its assigned lecturers (ADMIN, SUPER_ADMIN). */
export async function getCourseController(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = parseCourseId(request);
  if (!courseId) {
    invalidCourseId(response);
    return;
  }
  const course = await getCourseDetail(courseId);
  if (!course) {
    courseNotFound(response);
    return;
  }
  response.status(200).json({ course });
}

/** Lists a course's assigned lecturers (ADMIN, SUPER_ADMIN). */
export async function listCourseLecturersController(
  request: Request,
  response: Response,
): Promise<void> {
  const courseId = parseCourseId(request);
  if (!courseId) {
    invalidCourseId(response);
    return;
  }
  const lecturers = await listCourseLecturers(courseId);
  if (!lecturers) {
    courseNotFound(response);
    return;
  }
  response.status(200).json({ course_id: courseId, lecturers });
}

/** Renames a course and/or changes its code (SUPER_ADMIN). */
export async function updateCourseController(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = requireSuperAdmin(response, 'update courses');
  if (!principal) return;
  const courseId = parseCourseId(request);
  if (!courseId) {
    invalidCourseId(response);
    return;
  }
  const changes = parseCourseUpdate(request.body);
  if (!changes) {
    respondError(
      response,
      400,
      'INVALID_REQUEST',
      'Provide course_name (1-200 characters) and/or course_code (1-20 characters), and no other fields.',
    );
    return;
  }

  try {
    const result = await updateCourse(courseId, changes, principal.staff_id);
    if (result === 'NOT_FOUND') {
      courseNotFound(response);
      return;
    }
    if (result === 'CODE_CONFLICT') {
      respondError(response, 409, 'COURSE_CODE_ALREADY_EXISTS', 'A course with this code already exists.');
      return;
    }
    response.status(200).json({ course: result });
  } catch (error) {
    if (isUniqueViolation(error)) {
      respondError(response, 409, 'COURSE_CODE_ALREADY_EXISTS', 'A course with this code already exists.');
      return;
    }
    throw error;
  }
}

/**
 * Deletes a course and its lecturer assignments (SUPER_ADMIN). A course with
 * attendance sessions is refused so that attendance stays attributable.
 */
export async function deleteCourseController(
  request: Request,
  response: Response,
): Promise<void> {
  const principal = requireSuperAdmin(response, 'delete courses');
  if (!principal) return;
  const courseId = parseCourseId(request);
  if (!courseId) {
    invalidCourseId(response);
    return;
  }
  const result = await deleteCourse(courseId, principal.staff_id);
  if (result === 'NOT_FOUND') {
    courseNotFound(response);
    return;
  }
  if (result === 'HAS_SESSIONS') {
    respondError(
      response,
      409,
      'COURSE_HAS_SESSIONS',
      'This course has attendance sessions and cannot be deleted. Its attendance records must stay attributable.',
    );
    return;
  }
  response.status(200).json(result);
}
