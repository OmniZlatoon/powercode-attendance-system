import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('audit transaction and atomicity requirements', () => {
  it('staff creation includes operation and audit event in one CTE', () => {
    const identityModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'identity', 'models', 'identity.model.ts'),
      'utf8',
    );

    expect(identityModel).toContain('WITH email_lock AS');
    expect(identityModel).toContain('created_staff AS');
    expect(identityModel).toContain('audit_event AS');
  });

  it('academic catalog operations include operation and audit event in one CTE', () => {
    const academicModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'academic', 'models', 'academic.model.ts'),
      'utf8',
    );

    expect(academicModel).toContain('audit_event AS');
    expect(academicModel).toContain('pg_advisory_xact_lock');
  });

  it('super-admin bootstrap uses an advisory lock and audit CTE', () => {
    const bootstrap = readFileSync(
      join(process.cwd(), 'src', 'services', 'identity', 'bootstrap-super-admin.ts'),
      'utf8',
    );

    expect(bootstrap).toContain('pg_advisory_xact_lock');
    expect(bootstrap).toContain('audit_event AS');
  });

  it('audit protection remains database-trigger based', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TRIGGER audit_no_update_delete');
  });
});
