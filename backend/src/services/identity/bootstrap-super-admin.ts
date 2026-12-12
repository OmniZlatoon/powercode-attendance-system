import 'dotenv/config';
import { pool } from '../../db/pool';
import { runMigrations } from '../../db/migrate';
import { hashPassword } from './models/password';

const INITIAL_STAFF_NAME = 'Initial Super Administrator';

class BootstrapError extends Error {}

function readBootstrapCredentials(): { email: string; password: string } {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (!email || !password) {
    throw new BootstrapError(
      'Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in the local .env file.',
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
    throw new BootstrapError('SUPER_ADMIN_EMAIL must be a valid email address.');
  }
  if (password.length < 12 || password.length > 1024) {
    throw new BootstrapError('SUPER_ADMIN_PASSWORD must be between 12 and 1024 characters.');
  }

  return { email, password };
}

export async function bootstrapInitialSuperAdmin(): Promise<void> {
  const { email, password } = readBootstrapCredentials();
  await runMigrations();

  const passwordHash = await hashPassword(password);
  const result = await pool.query<{ staff_id: string }>(
    `WITH bootstrap_lock AS MATERIALIZED (
       SELECT pg_advisory_xact_lock(
         hashtextextended('powercode:initial-super-admin', 0)
       )
     ),
     created_staff AS (
       INSERT INTO identity.staff (staff_name, email, password, role)
       SELECT $2, $1, $3, 'SUPER_ADMIN'
         FROM bootstrap_lock
        WHERE NOT EXISTS (SELECT 1 FROM identity.staff)
       RETURNING staff_id::text
     ),
     audit_event AS (
       INSERT INTO audit.security_audit_logs
         (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
       SELECT 'SYSTEM', 'SYSTEM', 'SUPER_ADMIN_BOOTSTRAP', 'SUCCESS',
              'INITIAL_SUPER_ADMIN_CREATED',
              jsonb_build_object('staff_id', staff_id)
         FROM created_staff
       RETURNING id
     )
     SELECT created_staff.staff_id
       FROM created_staff
       JOIN audit_event ON true`,
    [email, INITIAL_STAFF_NAME, passwordHash],
  );

  if (result.rows[0]) {
    console.log(
      'Initial SUPER_ADMIN account created. Sign in through POST /api/auth/login to obtain a bearer token.',
    );
    return;
  }

  const state = await pool.query<{ staff_count: number }>(
    'SELECT count(*)::int AS staff_count FROM identity.staff',
  );
  if ((state.rows[0]?.staff_count ?? 0) > 0) {
    throw new BootstrapError(
      'Bootstrap is only allowed before the first staff account exists; no account was changed.',
    );
  }
  throw new BootstrapError('The initial SUPER_ADMIN account was not created.');
}

async function main(): Promise<void> {
  try {
    await bootstrapInitialSuperAdmin();
  } catch (error) {
    const message =
      error instanceof BootstrapError
        ? error.message
        : 'Database setup failed; check the local backend configuration.';
    console.error(`Initial SUPER_ADMIN bootstrap failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  void main();
}
