import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = join(process.cwd(), 'src', 'db', 'migrations');

describe('biometric device database migration', () => {
  it('defines the biometric device table', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE biometric_devices');
    expect(baseline).toContain('key_id');
    expect(baseline).toContain('public_key_pem');
  });

  it('allows Android and iOS device platforms', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain("'ANDROID','IOS'");
  });

  it('defines all documented device statuses', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain("'ACTIVE','INVALIDATED','REVOKED','UNSUPPORTED'");
  });

  it('enforces exactly one active device per student', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('one_active_device_per_student');
    expect(baseline).toContain('WHERE status = \'ACTIVE\'');
  });

  it('moves the device table into the devices schema', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("['devices', 'biometric_devices']");
    expect(migration).toContain('CREATE SCHEMA IF NOT EXISTS devices');
  });

  it('uses unique key IDs and student foreign keys', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toMatch(/key_id\s+VARCHAR\(255\) NOT NULL UNIQUE/);
    expect(baseline).toMatch(/matricule_number\s+VARCHAR\(30\) NOT NULL REFERENCES students/);
  });

  it('stores enrollment challenge hashes with expiry and consumption state', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '004_device_enrollment_challenges.js'),
      'utf8',
    );

    expect(migration).toContain('devices.device_enrollment_challenges');
    expect(migration).toContain('challenge_hash BYTEA');
    expect(migration).toContain('octet_length(challenge_hash) = 32');
    expect(migration).toContain('expires_at TIMESTAMPTZ');
    expect(migration).toContain('consumed_at TIMESTAMPTZ');
  });

  it('preserves historical audit device IDs after device rows are deleted', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '007_preserve_audit_device_ids.js'),
      'utf8',
    );

    expect(migration).toContain('security_audit_logs_device_id_fkey');
    expect(migration).toContain('audit.security_audit_logs.device_id');
    expect(migration).toContain('Historical device identifier');
    expect(migration).toContain('forward-only');
  });

  it('preserves historical attendance device IDs after device rows are deleted', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '008_preserve_historical_attendance_device_ids.js'),
      'utf8',
    );

    expect(migration).toContain('authentication_challenges_device_id_fkey');
    expect(migration).toContain('attendance_records_device_id_fkey');
    expect(migration).toContain('attendance_records.device_id');
    expect(migration).toContain('forward-only');
  });
});
