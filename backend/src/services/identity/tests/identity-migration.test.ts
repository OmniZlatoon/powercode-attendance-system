import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = join(process.cwd(), 'src', 'db', 'migrations');

describe('identity database migration', () => {
  it('defines staff and student tables', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE staff');
    expect(baseline).toContain('CREATE TABLE students');
  });

  it('defines staff role constraints', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain("'LECTURER','ADMIN','SUPER_ADMIN'");
  });

  it('defines student level constraints', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('200,300,400, 600');
  });

  it('moves identity tables into service-owned schemas', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("['identity', 'staff']");
    expect(migration).toContain("['identity', 'students']");
  });

  it('adds staff activity and timestamp metadata', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain('is_active BOOLEAN');
    expect(migration).toContain('created_at TIMESTAMPTZ');
  });

  it('creates an expiring, single-use challenge table for biometric sign-in', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '006_student_biometric_login_challenges.js'),
      'utf8',
    );

    expect(migration).toContain(
      'CREATE TABLE devices.student_biometric_login_challenges',
    );
    expect(migration).toContain(
      'REFERENCES devices.biometric_devices(id) ON DELETE CASCADE',
    );
    expect(migration).toContain('CHECK (octet_length(challenge_hash) = 32)');
    expect(migration).toContain('consumed_at TIMESTAMPTZ');
  });
});
