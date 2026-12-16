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
