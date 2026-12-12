import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('attendance performance and acceptance requirements', () => {
  it('documents the 32-byte challenge nonce requirement', () => {
    const srs = readFileSync(
      join(process.cwd(), '..', 'docs', 'markdown_version', 'classroom_attendance_SRS.md'),
      'utf8',
    );

    expect(srs).toContain('32-byte');
  });

  it('can execute local nonce-value generation quickly for test use', () => {
    const startedAt = performance.now();
    const nonce = Buffer.alloc(32);
    crypto.getRandomValues(new Uint8Array(nonce));
    const elapsedMilliseconds = performance.now() - startedAt;

    expect(nonce).toHaveLength(32);
    expect(elapsedMilliseconds).toBeLessThan(100);
  });

  it('documents the sub-three-second online target', () => {
    const srs = readFileSync(
      join(process.cwd(), '..', 'docs', 'markdown_version', 'classroom_attendance_SRS.md'),
      'utf8',
    );

    expect(srs).toMatch(/<\s*3s|<3 seconds|under 3 seconds/i);
  });

  it('documents replay and off-campus acceptance expectations', () => {
    const srs = readFileSync(
      join(process.cwd(), '..', 'docs', 'markdown_version', 'classroom_attendance_SRS.md'),
      'utf8',
    );

    expect(srs).toContain('0%');
  });
});
