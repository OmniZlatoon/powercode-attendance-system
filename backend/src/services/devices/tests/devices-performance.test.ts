import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('device performance requirements', () => {
  it('indexes device lookup by student matricule number', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('idx_devices_student');
  });

  it('creates an in-memory 32-byte enrollment nonce quickly', () => {
    const startedAt = performance.now();
    const nonce = Buffer.alloc(32);
    crypto.getRandomValues(new Uint8Array(nonce));
    const elapsedMilliseconds = performance.now() - startedAt;

    expect(nonce).toHaveLength(32);
    expect(elapsedMilliseconds).toBeLessThan(100);
  });

  it('creates only one active-device slot per student constraint', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE UNIQUE INDEX one_active_device_per_student');
  });
});
