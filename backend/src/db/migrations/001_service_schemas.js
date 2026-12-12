const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const tables = [
  ['academic', 'departments'],
  ['identity', 'staff'],
  ['academic', 'courses'],
  ['identity', 'students'],
  ['devices', 'biometric_devices'],
  ['sessions', 'attendance_sessions'],
  ['attendance', 'authentication_challenges'],
  ['attendance', 'attendance_records'],
  ['audit', 'security_audit_logs'],
];

exports.up = async (pgm) => {
  const baseline = await pgm.db.query(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])`,
    [tables.map(([, table]) => table)],
  );
  const existingTables = new Set(baseline.rows.map(({ table_name }) => table_name));

  if (existingTables.size === 0) {
    const alreadyNamespaced = await pgm.db.query(
      `SELECT count(*)::integer AS count
         FROM information_schema.tables
        WHERE (table_schema, table_name) IN (
          ('academic', 'departments'),
          ('identity', 'staff'),
          ('academic', 'courses'),
          ('identity', 'students'),
          ('devices', 'biometric_devices'),
          ('sessions', 'attendance_sessions'),
          ('attendance', 'authentication_challenges'),
          ('attendance', 'attendance_records'),
          ('audit', 'security_audit_logs')
        )`,
    );
    if (alreadyNamespaced.rows[0].count !== 0) {
      throw new Error(
        'The service schema is only partially present; refusing to create duplicate baseline tables.',
      );
    }

    const schema = readFileSync(
      join(__dirname, 'Database_Schema_V1.2.sql'),
      'utf8',
    );
    await pgm.db.query(schema);
  } else if (existingTables.size !== tables.length) {
    throw new Error(
      'The baseline schema is incomplete; refusing to move a partial database schema.',
    );
  }

  pgm.sql(`
    CREATE SCHEMA IF NOT EXISTS academic;
    CREATE SCHEMA IF NOT EXISTS identity;
    CREATE SCHEMA IF NOT EXISTS devices;
    CREATE SCHEMA IF NOT EXISTS sessions;
    CREATE SCHEMA IF NOT EXISTS attendance;
    CREATE SCHEMA IF NOT EXISTS audit;

    DO $$
    BEGIN
      ${tables
        .map(
          ([schemaName, tableName]) => `
      IF to_regclass('public.${tableName}') IS NOT NULL THEN
        ALTER TABLE public.${tableName} SET SCHEMA ${schemaName};
      ELSIF to_regclass('${schemaName}.${tableName}') IS NULL THEN
        RAISE EXCEPTION 'Required table ${tableName} is missing from public and ${schemaName}';
      END IF;`,
        )
        .join('\n')}
    END
    $$;

    ALTER TABLE sessions.attendance_sessions
      RENAME COLUMN lecturer_id TO staff_id;
    ALTER INDEX sessions.idx_sessions_lecturer
      RENAME TO idx_sessions_staff;
    ALTER TABLE identity.students
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
    ALTER TABLE identity.staff
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE audit.security_audit_logs
      DROP CONSTRAINT IF EXISTS security_audit_logs_actor_type_check;
    ALTER TABLE audit.security_audit_logs
      ADD CONSTRAINT security_audit_logs_actor_type_check
      CHECK (actor_type IN ('STUDENT', 'STAFF', 'SYSTEM'));
    CREATE TABLE IF NOT EXISTS academic.lecturer_courses (
      staff_id BIGINT NOT NULL REFERENCES identity.staff(staff_id),
      course_id BIGINT NOT NULL REFERENCES academic.courses(course_id),
      assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (staff_id, course_id)
    );
    CREATE INDEX IF NOT EXISTS idx_lecturer_courses_course
      ON academic.lecturer_courses (course_id);
    ALTER FUNCTION public.block_audit_changes() SET SCHEMA audit;
  `);
};

exports.down = async () => {
  throw new Error(
    'The service-schema migration is forward-only to protect application data.',
  );
};
