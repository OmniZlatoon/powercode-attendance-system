import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('audit log immutability', () => {
  it('defines a trigger function that blocks modifications', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE FUNCTION block_audit_changes');
    expect(baseline).toContain('RAISE EXCEPTION');
  });

  it('blocks both update and delete operations', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toMatch(/BEFORE UPDATE OR DELETE ON security_audit_logs/);
  });

  it('keeps audit operations separate from update or delete application routes', () => {
    const routes = readFileSync(
      join(process.cwd(), 'src', 'services', 'audit', 'routes', 'audit.routes.ts'),
      'utf8',
    );

    expect(routes).toContain("auditRoutes.get('/audit'");
    expect(routes).not.toContain('.patch(');
    expect(routes).not.toContain('.put(');
    expect(routes).not.toContain('.delete(');
  });
});
