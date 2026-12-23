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
});
