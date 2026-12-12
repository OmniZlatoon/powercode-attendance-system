import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('session audit requirements', () => {
  it('supports staff session ownership in immutable audit records', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE security_audit_logs');
    expect(baseline).toContain('actor_type');
  });

  it('defines append-only audit protection for session actions', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('block_audit_changes');
    expect(baseline).toContain('audit_no_update_delete');
  });

  it('links sessions to staff ownership in the migration', () => {
    const migration = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain('RENAME COLUMN lecturer_id TO staff_id');
  });
});
