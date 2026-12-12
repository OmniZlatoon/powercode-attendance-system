import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = join(process.cwd(), 'src', 'db', 'migrations');

describe('audit database migration', () => {
  it('defines the security audit log table', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE security_audit_logs');
    expect(baseline).toContain('actor_type');
    expect(baseline).toMatch(/actor_type\s+VARCHAR\(7\)/);
    expect(baseline).toContain('event_type');
    expect(baseline).toContain('outcome');
    expect(baseline).toContain('metadata_json');
  });

  it('defines append-only update and delete protection', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('security_audit_logs is append-only');
    expect(baseline).toContain('BEFORE UPDATE OR DELETE');
    expect(baseline).toContain('audit_no_update_delete');
  });

  it('allows only student, staff, or system actors', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("CHECK (actor_type IN ('STUDENT', 'STAFF', 'SYSTEM'))");
  });

  it('moves audit records into the audit service schema', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("['audit', 'security_audit_logs']");
    expect(migration).toContain('CREATE SCHEMA IF NOT EXISTS audit');
  });

  it('creates an index for actor and timestamp inspection queries', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('idx_audit_actor');
  });
});
