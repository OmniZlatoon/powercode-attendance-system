import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('session performance requirements', () => {
  it('defines indexes for session course and lecturer ownership lookup', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('idx_sessions_course');
    expect(baseline).toContain('idx_sessions_lecturer');
  });

  it('indexes challenge session lookup used by attendance verification', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('idx_challenges_session');
  });

  it('indexes attendance records for session roster retrieval', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('idx_records_session');
  });
});
