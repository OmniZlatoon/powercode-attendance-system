import { pool } from '../../../db/pool';

export type StaffRole = 'LECTURER' | 'ADMIN' | 'SUPER_ADMIN';

export interface StudentRegistrationInput {
  matricule_number: string;
  fullname: string;
  email: string;
  password: string;
  department_id: number;
  level: 200 | 300 | 400 | 600;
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

export interface StudentLoginAccount {
  matricule_number: string;
  password: string;
}

export interface CreatedStaffAccount {
  staff_id: string;
  staff_name: string;
  email: string;
  role: StaffRole;
}

export type LoginAuditActor = 'STAFF' | 'STUDENT' | 'SYSTEM';
export type LoginAuditOutcome = 'SUCCESS' | 'FAILURE' | 'FORBIDDEN';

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
     VALUES ($1, $2, 'STAFF_LOGIN', $3, $4)`,
    [actorId, actorType, outcome, reasonCode],
  );
}
