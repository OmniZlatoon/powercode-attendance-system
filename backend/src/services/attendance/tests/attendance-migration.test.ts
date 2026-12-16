import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = join(process.cwd(), 'src', 'db', 'migrations');

describe('attendance database migration', () => {
  it('defines authentication challenges and attendance records', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE authentication_challenges');
    expect(baseline).toContain('nonce_bytes');
    expect(baseline).toContain('CREATE TABLE attendance_records');
  });

  it('defines replay protection and unique student-session attendance', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('one_qr_use_per_student');
    expect(baseline).toContain('one_record_per_student_session');
  });

  it('defines allowed sync modes and attendance statuses', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('ONLINE_REALTIME');
    expect(baseline).toContain('OFFLINE_CAMPUS_SYNC');
    expect(baseline).toContain('MANUAL_EXCEPTION');
    expect(baseline).toContain('PRESENT');
    expect(baseline).toContain('REVIEW_REQUIRED');
    expect(baseline).toContain('REJECTED');
  });

  it('defines append-only audit protection', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('block_audit_changes');
    expect(baseline).toContain('audit_no_update_delete');
  });

  it('moves attendance tables into service-owned schemas', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("['attendance', 'authentication_challenges']");
    expect(migration).toContain("['attendance', 'attendance_records']");
  });
});
