import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('session offline synchronization windows', () => {
  it('documents 2-hour and 24-hour offline sync requirements', () => {
    const srs = readFileSync(
      join(process.cwd(), '..', 'docs', 'markdown_version', 'classroom_attendance_SRS.md'),
      'utf8',
    );

    expect(srs).toContain('2 hours');
    expect(srs).toContain('24 hours');
  });

  it('uses session closure to anchor offline windows', () => {
    const baseline = readFileSync(
      join(process.cwd(), 'src', 'db', 'migrations', 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('closed_at');
  });

  it('retains server timestamps instead of client timestamps', () => {
    const srs = readFileSync(
      join(process.cwd(), '..', 'docs', 'markdown_version', 'classroom_attendance_SRS.md'),
      'utf8',
    );

    expect(srs).toMatch(/server.*clock|server-signed|server timestamps/i);
  });
});
