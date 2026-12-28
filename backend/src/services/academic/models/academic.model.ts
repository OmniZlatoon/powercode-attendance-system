import type { PoolClient } from 'pg';
import { pool } from '../../../db/pool';

export interface Department {
  dept_id: string;
  dept_name: string;
}

export interface Course {
  course_id: string;
  course_name: string;
  course_code: string;
}

export async function listDepartments(): Promise<Department[]> {
  const result = await pool.query<Department>(
    'SELECT dept_id, dept_name FROM academic.departments ORDER BY dept_name',
  );
  return result.rows;
}

export async function createDepartment(
  deptName: string,
  createdByStaffId: string,
): Promise<Department | null> {
  const result = await pool.query<Department>(
    `WITH name_lock AS MATERIALIZED (
       SELECT pg_advisory_xact_lock(hashtextextended(lower($1), 0))
     ),
     created_department AS (
       INSERT INTO academic.departments (dept_name)
       SELECT $1
         FROM name_lock
        WHERE NOT EXISTS (
          SELECT 1
            FROM academic.departments
           WHERE lower(dept_name) = lower($1)
        )
       RETURNING dept_id::text, dept_name
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       SELECT $2, 'STAFF', 'DEPARTMENT_CREATE', 'SUCCESS',
              'DEPARTMENT_CREATED',
              jsonb_build_object('dept_id', dept_id, 'dept_name', dept_name)
         FROM created_department
       RETURNING id
     )
     SELECT created_department.dept_id, created_department.dept_name
       FROM created_department
       JOIN audit_event ON true`,
    [deptName, createdByStaffId],
  );
  return result.rows[0] ?? null;
}

export async function listCourses(): Promise<Course[]> {
  const result = await pool.query<Course>(
    'SELECT course_id::text, course_name, course_code FROM academic.courses ORDER BY course_code, course_name',
  );
  return result.rows;
}

export async function createCourse(
  courseName: string,
  courseCode: string,
  createdByStaffId: string,
): Promise<Course | null> {
  const result = await pool.query<Course>(
    `WITH code_lock AS MATERIALIZED (
       SELECT pg_advisory_xact_lock(hashtextextended(lower($2), 0))
     ),
     created_course AS (
       INSERT INTO academic.courses (course_name, course_code)
       SELECT $1, $2
         FROM code_lock
        WHERE NOT EXISTS (
          SELECT 1
            FROM academic.courses
           WHERE upper(course_code) = upper($2)
        )
       RETURNING course_id::text, course_name, course_code
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       SELECT $3, 'STAFF', 'COURSE_CREATE', 'SUCCESS',
              'COURSE_CREATED',
              jsonb_build_object('course_id', course_id, 'course_code', course_code)
         FROM created_course
       RETURNING id
     )
     SELECT created_course.course_id, created_course.course_name,
            created_course.course_code
       FROM created_course
       JOIN audit_event ON true`,
    [courseName, courseCode, createdByStaffId],
  );
  return result.rows[0] ?? null;
}

export interface CourseLecturer {
  staff_id: string;
  staff_name: string;
  email: string;
  is_active: boolean;
  assigned_at: string;
}

export interface CourseDetail extends Course {
  lecturers: CourseLecturer[];
}

export type CourseUpdate = { course_name?: string; course_code?: string };

async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await work(client);
    await client.query('COMMIT');
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error ? rollbackError : new Error('Rollback failed.');
      }
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function selectCourseLecturers(
  db: Pick<PoolClient, 'query'>,
  courseId: string,
): Promise<CourseLecturer[]> {
  const result = await db.query<Omit<CourseLecturer, 'assigned_at'> & { assigned_at: Date | string }>(
    `SELECT staff.staff_id::text, staff.staff_name, staff.email, staff.is_active,
            assignment.assigned_at
       FROM academic.lecturer_courses AS assignment
       JOIN identity.staff AS staff ON staff.staff_id = assignment.staff_id
      WHERE assignment.course_id = $1::bigint
      ORDER BY staff.staff_name, staff.staff_id`,
    [courseId],
  );
  return result.rows.map((row) => ({
    staff_id: row.staff_id,
    staff_name: row.staff_name,
    email: row.email,
    is_active: row.is_active,
    assigned_at: toIso(row.assigned_at),
  }));
}

/** Returns the course with its assigned lecturers, or null if it does not exist. */
export async function getCourseDetail(courseId: string): Promise<CourseDetail | null> {
  const course = await pool.query<Course>(
    `SELECT course_id::text, course_name, course_code
       FROM academic.courses
      WHERE course_id = $1::bigint`,
    [courseId],
  );
  if (!course.rows[0]) return null;
  return { ...course.rows[0], lecturers: await selectCourseLecturers(pool, courseId) };
}

/** Lists a course's assigned lecturers, or null if the course does not exist. */
export async function listCourseLecturers(courseId: string): Promise<CourseLecturer[] | null> {
  const course = await pool.query(
    'SELECT 1 FROM academic.courses WHERE course_id = $1::bigint',
    [courseId],
  );
  if (course.rows.length === 0) return null;
  return selectCourseLecturers(pool, courseId);
}

/**
 * Renames a course and/or changes its code. The new code is serialized with
 * the same advisory lock as course creation, so two writers cannot both claim
 * one code.
 */
export async function updateCourse(
  courseId: string,
  changes: CourseUpdate,
  updatedByStaffId: string,
): Promise<Course | 'NOT_FOUND' | 'CODE_CONFLICT'> {
  return withTransaction(async (client) => {
    if (changes.course_code !== undefined) {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended(lower($1), 0))', [
        changes.course_code,
      ]);
    }
    const current = await client.query<Course>(
      `SELECT course_id::text, course_name, course_code
         FROM academic.courses
        WHERE course_id = $1::bigint
        FOR UPDATE`,
      [courseId],
    );
    const before = current.rows[0];
    if (!before) return 'NOT_FOUND';

    if (changes.course_code !== undefined) {
      const clash = await client.query(
        `SELECT 1 FROM academic.courses
          WHERE upper(course_code) = upper($1) AND course_id <> $2::bigint`,
        [changes.course_code, courseId],
      );
      if (clash.rows.length > 0) return 'CODE_CONFLICT';
    }

    const updated = await client.query<Course>(
      `UPDATE academic.courses
          SET course_name = COALESCE($2, course_name),
              course_code = COALESCE($3, course_code)
        WHERE course_id = $1::bigint
        RETURNING course_id::text, course_name, course_code`,
      [courseId, changes.course_name ?? null, changes.course_code ?? null],
    );
    const after = updated.rows[0];
    await client.query(
      `INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       VALUES ($1, 'STAFF', 'COURSE_UPDATE', 'SUCCESS', 'COURSE_UPDATED', $2::jsonb)`,
      [
        updatedByStaffId,
        JSON.stringify({
          course_id: courseId,
          previous_course_code: before.course_code,
          course_code: after.course_code,
          name_changed: before.course_name !== after.course_name,
        }),
      ],
    );
    return after;
  });
}

/**
 * Deletes a course and its lecturer assignments. A course that has ever had an
 * attendance session is kept, because its sessions and attendance records
 * must remain attributable.
 */
export async function deleteCourse(
  courseId: string,
  deletedByStaffId: string,
): Promise<
  | { course: Course; removed_assignments: number }
  | 'NOT_FOUND'
  | 'HAS_SESSIONS'
> {
  return withTransaction(async (client) => {
    // FOR UPDATE conflicts with the key-share lock a new session's foreign
    // key takes, so no session can be opened for this course meanwhile.
    const current = await client.query<Course>(
      `SELECT course_id::text, course_name, course_code
         FROM academic.courses
        WHERE course_id = $1::bigint
        FOR UPDATE`,
      [courseId],
    );
    const course = current.rows[0];
    if (!course) return 'NOT_FOUND';

    const sessions = await client.query(
      'SELECT 1 FROM sessions.attendance_sessions WHERE course_id = $1::bigint LIMIT 1',
      [courseId],
    );
    if (sessions.rows.length > 0) return 'HAS_SESSIONS';

    const assignments = await client.query(
      'DELETE FROM academic.lecturer_courses WHERE course_id = $1::bigint',
      [courseId],
    );
    await client.query('DELETE FROM academic.courses WHERE course_id = $1::bigint', [courseId]);
    const removedAssignments = assignments.rowCount ?? 0;
    await client.query(
      `INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       VALUES ($1, 'STAFF', 'COURSE_DELETE', 'SUCCESS', 'COURSE_DELETED', $2::jsonb)`,
      [
        deletedByStaffId,
        JSON.stringify({
          course_id: courseId,
          course_code: course.course_code,
          removed_assignments: removedAssignments,
        }),
      ],
    );
    return { course, removed_assignments: removedAssignments };
  });
}

export async function assignLecturerToCourse(
  staffId: string,
  courseId: string,
  assignedByStaffId: string,
): Promise<{ staff_id: string; course_id: string } | null> {
  const result = await pool.query<{ staff_id: string; course_id: string }>(
    `WITH eligible_staff AS (
       SELECT staff_id
         FROM identity.staff
        WHERE staff_id = $1::bigint
          AND role = 'LECTURER'
          AND is_active = true
     ),
     eligible_course AS (
       SELECT course_id
         FROM academic.courses
        WHERE course_id = $2::bigint
     ),
     assigned AS (
       INSERT INTO academic.lecturer_courses (staff_id, course_id)
       SELECT eligible_staff.staff_id, eligible_course.course_id
         FROM eligible_staff
         CROSS JOIN eligible_course
       ON CONFLICT (staff_id, course_id) DO NOTHING
       RETURNING staff_id::text, course_id::text
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       SELECT $3, 'STAFF', 'LECTURER_COURSE_ASSIGN', 'SUCCESS',
              'LECTURER_COURSE_ASSIGNED',
              jsonb_build_object('staff_id', staff_id, 'course_id', course_id)
         FROM assigned
       RETURNING id
     )
     SELECT assigned.staff_id, assigned.course_id
       FROM assigned
       JOIN audit_event ON true`,
    [staffId, courseId, assignedByStaffId],
  );
  return result.rows[0] ?? null;
}

export async function removeLecturerFromCourse(
  staffId: string,
  courseId: string,
  removedByStaffId: string,
): Promise<boolean> {
  const result = await pool.query(
    `WITH removed AS (
       DELETE FROM academic.lecturer_courses
        WHERE staff_id = $1::bigint
          AND course_id = $2::bigint
       RETURNING staff_id::text, course_id::text
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       SELECT $3, 'STAFF', 'LECTURER_COURSE_REMOVE', 'SUCCESS',
              'LECTURER_COURSE_REMOVED',
              jsonb_build_object('staff_id', staff_id, 'course_id', course_id)
         FROM removed
       RETURNING id
     )
     SELECT 1 FROM removed JOIN audit_event ON true`,
    [staffId, courseId, removedByStaffId],
  );
  return result.rowCount !== null && result.rowCount > 0;
}

/** Returns an existing lecturer-course assignment, or null. */
export async function findLecturerAssignment(
  staffId: string,
  courseId: string,
): Promise<{ staff_id: string; course_id: string } | null> {
  const result = await pool.query<{ staff_id: string; course_id: string }>(
    `SELECT staff_id::text, course_id::text
       FROM academic.lecturer_courses
      WHERE staff_id = $1::bigint AND course_id = $2::bigint`,
    [staffId, courseId],
  );
  return result.rows[0] ?? null;
}
