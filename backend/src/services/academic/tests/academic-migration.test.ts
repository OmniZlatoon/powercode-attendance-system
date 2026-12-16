import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDirectory = join(process.cwd(), 'src', 'db', 'migrations');

describe('academic database migration', () => {
  it('defines departments and courses in the academic schema baseline', () => {
    const baseline = readFileSync(
      join(migrationsDirectory, 'Database_Schema_V1.2.sql'),
      'utf8',
    );

    expect(baseline).toContain('CREATE TABLE departments');
    expect(baseline).toContain('dept_name VARCHAR(150) NOT NULL UNIQUE');
    expect(baseline).toContain('CREATE TABLE courses');
    expect(baseline).toContain('course_name VARCHAR(200) NOT NULL');
    expect(baseline).toContain('course_code VARCHAR(20)  NOT NULL UNIQUE');
  });

  it('creates lecturer-course assignments with staff and course foreign keys', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain(
      'CREATE TABLE IF NOT EXISTS academic.lecturer_courses',
    );
    expect(migration).toContain(
      'staff_id BIGINT NOT NULL REFERENCES identity.staff(staff_id)',
    );
    expect(migration).toContain(
      'course_id BIGINT NOT NULL REFERENCES academic.courses(course_id)',
    );
    expect(migration).toContain(
      'PRIMARY KEY (staff_id, course_id)',
    );
  });

  it('remains forward-only and refuses destructive migration rollback', () => {
    const migration = readFileSync(
      join(migrationsDirectory, '001_service_schemas.js'),
      'utf8',
    );

    expect(migration).toContain('exports.down = async () =>');
    expect(migration).toContain('throw new Error');
    expect(migration).toContain('forward-only');
  });
});
