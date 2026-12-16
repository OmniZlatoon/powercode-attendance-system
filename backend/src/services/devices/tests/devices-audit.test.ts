import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('device audit requirements', () => {
  it('defines append-only security audit records for device actions', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE security_audit_logs');
    expect(baseline).toContain('block_audit_changes');
  });

  it('supports student and staff actor types for device events', () => {
    const migration = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("('STUDENT', 'STAFF', 'SYSTEM')");
  });

  it('does not store private keys in biometric device metadata', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).not.toMatch(/private_key|fingerprint_template|face_template/i);
  });
});
