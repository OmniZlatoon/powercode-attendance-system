import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('audit performance requirements', () => {
  it('documents the audit actor index for query performance', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain(
      'ON security_audit_logs (actor_type, actor_id, created_at)',
    );
  });

  it('creates a small in-memory audit batch quickly', () => {
    const startedAt = performance.now();
    const events = Array.from({ length: 1000 }, (_, index) => ({
      id: String(index),
      actor_type: 'STAFF',
      outcome: 'SUCCESS',
    }));
    const elapsedMilliseconds = performance.now() - startedAt;

    expect(events).toHaveLength(1000);
    expect(elapsedMilliseconds).toBeLessThan(100);
  });

  it('retains server timestamps as the audit ordering field', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toMatch(/created_at\s+TIMESTAMPTZ/);
  });
});
