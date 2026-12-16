import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = join(process.cwd(), 'src', 'db', 'migrations');

describe('session database migration', () => {
  it('defines attendance sessions', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE attendance_sessions');
    expect(baseline).toContain('course_id');
    expect(baseline).toContain('lecturer_id');
  });

  it('defines open and closed statuses', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain("'OPEN','CLOSED'");
  });

  it('defines geofence radius limits from 30 to 50 metres', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('BETWEEN 30 AND 50');
  });

  it('renames the lecturer owner column to staff_id', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain(
      'RENAME COLUMN lecturer_id TO staff_id',
    );
  });

  it('moves attendance sessions into the sessions schema', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain("['sessions', 'attendance_sessions']");
  });

  it('defines opened and closed timestamps', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('opened_at');
    expect(baseline).toContain('closed_at');
  });
});
