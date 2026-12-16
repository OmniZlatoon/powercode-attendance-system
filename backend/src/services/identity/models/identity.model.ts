import { pool } from '../../../db/pool';
import { allocateStudentMatricule } from './student-matricule.model';

export type StaffRole = 'LECTURER' | 'ADMIN' | 'SUPER_ADMIN';

export interface StudentRegistrationInput {
  fullname: string;
  email: string;
  passwordHash: string;
  department_id: string;
  level: 200 | 300 | 400 | 600;
}

export interface StudentProfile {
  matricule_number: string;
  fullname: string;
  email: string;
  department_id: string;
  department_name: string;
  level: 200 | 300 | 400 | 600;
}

export interface StudentLoginAccount extends StudentProfile {
  password: string;
}

export interface StaffPrincipal {
  staff_id: string;
  role: StaffRole;
}

export interface StaffAccount extends StaffPrincipal {
  staff_name: string;
  email: string;
  password: string;
  is_active: boolean;
}

export interface CreatedStaffAccount {
  staff_id: string;
  staff_name: string;
  email: string;
  role: StaffRole;
}

export type LoginAuditActor = 'STAFF' | 'STUDENT' | 'SYSTEM';
export type LoginAuditOutcome = 'SUCCESS' | 'FAILURE' | 'FORBIDDEN';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23503'
  );
}

export async function createStudentAccount(
  input: StudentRegistrationInput,
  at = new Date(),
): Promise<StudentProfile | null> {
  const client = await pool.connect();
  let transactionOpen = false;
  let releaseError: Error | undefined;

  try {
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [input.email],
    );

    const existing = await client.query<{ matricule_number: string }>(
      `SELECT matricule_number
         FROM identity.students
        WHERE lower(email) = $1
        LIMIT 1
        FOR UPDATE`,
      [input.email],
    );
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return null;
    }

    const matriculeNumber = await allocateStudentMatricule(client, at);
    const inserted = await client.query<StudentProfile>(
      `INSERT INTO identity.students
         (matricule_number, fullname, email, password, department_id, level)
       VALUES ($1, $2, $3, $4, $5::bigint, $6)
       RETURNING matricule_number, fullname, email,
                 department_id::text AS department_id, level`,
      [
        matriculeNumber,
        input.fullname,
        input.email,
        input.passwordHash,
        input.department_id,
        input.level,
      ],
    );
    const student = inserted.rows[0];
    if (!student) throw new Error('Student account insert returned no row.');

    const department = await client.query<{ department_name: string }>(
      `SELECT dept_name AS department_name
         FROM academic.departments
        WHERE dept_id = $1::bigint`,
      [student.department_id],
    );
    const departmentName = department.rows[0]?.department_name;
    if (!departmentName) {
      throw new Error('The student department disappeared during account creation.');
    }

    await client.query(
      `INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       VALUES ($1, 'STUDENT', 'STUDENT_REGISTER', 'SUCCESS',
               'STUDENT_ACCOUNT_CREATED', jsonb_build_object('department_id', $2::text, 'level', $3::integer))`,
      [student.matricule_number, student.department_id, student.level],
    );

    await client.query('COMMIT');
    transactionOpen = false;
    return { ...student, department_name: departmentName };
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError =
          rollbackError instanceof Error
            ? rollbackError
            : new Error('Student registration rollback failed.');
        throw new AggregateError(
          [error, rollbackError],
          'Student registration failed and the transaction could not be rolled back.',
        );
      }
    }
    if (isUniqueViolation(error)) return null;
    if (isForeignKeyViolation(error)) {
      const invalidDepartment = new Error('The selected department does not exist.');
      invalidDepartment.name = 'InvalidStudentDepartmentError';
      throw invalidDepartment;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export async function findStudentByIdentifier(
  identifier: string,
): Promise<StudentLoginAccount | null> {
  const result = await pool.query<StudentLoginAccount>(
    `SELECT student.matricule_number, student.fullname, student.email,
            student.password, student.department_id::text AS department_id,
            department.dept_name AS department_name, student.level
       FROM identity.students AS student
       JOIN academic.departments AS department
         ON department.dept_id = student.department_id
      WHERE lower(student.email) = $1
         OR lower(student.matricule_number) = lower($1)
      LIMIT 1`,
    [identifier],
  );
  return result.rows[0] ?? null;
}

export async function findStudentProfile(
  matriculeNumber: string,
): Promise<StudentProfile | null> {
  const result = await pool.query<StudentProfile>(
    `SELECT student.matricule_number, student.fullname, student.email,
            student.department_id::text AS department_id,
            department.dept_name AS department_name, student.level
       FROM identity.students AS student
       JOIN academic.departments AS department
         ON department.dept_id = student.department_id
      WHERE student.matricule_number = $1
      LIMIT 1`,
    [matriculeNumber],
  );
  return result.rows[0] ?? null;
}

export async function createStaffAccount(input: {
  staff_name: string;
  email: string;
  passwordHash: string;
  role: StaffRole;
  createdByStaffId: string;
}): Promise<CreatedStaffAccount | null> {
  const result = await pool.query<CreatedStaffAccount>(
    `WITH email_lock AS MATERIALIZED (
       SELECT pg_advisory_xact_lock(hashtextextended($1, 0))
     ),
     created_staff AS (
       INSERT INTO identity.staff (staff_name, email, password, role)
       SELECT $2, $1, $3, $4
         FROM email_lock
        WHERE NOT EXISTS (
          SELECT 1
            FROM identity.staff
           WHERE lower(email) = $1
        )
       RETURNING staff_id::text, staff_name, email, role
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       SELECT $5, 'STAFF', 'STAFF_CREATE', 'SUCCESS', 'STAFF_ACCOUNT_CREATED',
              jsonb_build_object(
                'created_staff_id', staff_id,
                'role', role
              )
         FROM created_staff
       RETURNING id
     )
     SELECT created_staff.staff_id, created_staff.staff_name,
            created_staff.email, created_staff.role
       FROM created_staff
       JOIN audit_event ON true`,
    [
      input.email,
      input.staff_name,
      input.passwordHash,
      input.role,
      input.createdByStaffId,
    ],
  );
  return result.rows[0] ?? null;
}

export async function findStaffByEmail(email: string): Promise<StaffAccount | null> {
  const result = await pool.query<StaffAccount>(
    `SELECT staff_id::text, staff_name, email, password, role, is_active
       FROM identity.staff
      WHERE lower(email) = $1
      LIMIT 1`,
    [email],
  );
  return result.rows[0] ?? null;
}

export async function findStudentByEmail(
  email: string,
): Promise<StudentLoginAccount | null> {
  const result = await pool.query<StudentLoginAccount>(
    `SELECT matricule_number, password
       FROM identity.students
      WHERE lower(email) = $1
      LIMIT 1`,
    [email],
  );
  return result.rows[0] ?? null;
}

export async function recordLoginAudit(
  actorId: string,
  actorType: LoginAuditActor,
  outcome: LoginAuditOutcome,
  reasonCode: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO audit.security_audit_logs
       (actor_id, actor_type, event_type, outcome, reason_code)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      actorId,
      actorType,
      actorType === 'STAFF' ? 'STAFF_LOGIN' : 'STUDENT_LOGIN',
      outcome,
      reasonCode,
    ],
  );
}
