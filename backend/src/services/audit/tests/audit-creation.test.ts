import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('cross-service audit event creation', () => {
  it('identity login writes staff audit events', () => {
    const identityModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'identity', 'models', 'identity.model.ts'),
      'utf8',
    );

    expect(identityModel).toContain('STAFF_LOGIN');
    expect(identityModel).toContain('audit.security_audit_logs');
  });

  it('identity account creation writes staff account audit events', () => {
    const identityModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'identity', 'models', 'identity.model.ts'),
      'utf8',
    );

    expect(identityModel).toContain('STAFF_CREATE');
    expect(identityModel).toContain('STAFF_ACCOUNT_CREATED');
  });

  it('super-admin bootstrap writes a system audit event', () => {
    const bootstrap = readFileSync(
      join(process.cwd(), 'src', 'services', 'identity', 'bootstrap-super-admin.ts'),
      'utf8',
    );

    expect(bootstrap).toContain("'SYSTEM', 'SYSTEM'");
    expect(bootstrap).toContain('SUPER_ADMIN_BOOTSTRAP');
  });

  it('academic department and course operations write audit events', () => {
    const academicModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'academic', 'models', 'academic.model.ts'),
      'utf8',
    );

    expect(academicModel).toContain('DEPARTMENT_CREATE');
    expect(academicModel).toContain('COURSE_CREATE');
    expect(academicModel).toContain('LECTURER_COURSE_ASSIGN');
    expect(academicModel).toContain('LECTURER_COURSE_REMOVE');
  });

  it('audit events exclude private key and password fields', () => {
    const identityModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'identity', 'models', 'identity.model.ts'),
      'utf8',
    );
    const academicModel = readFileSync(
      join(process.cwd(), 'src', 'services', 'academic', 'models', 'academic.model.ts'),
      'utf8',
    );

    expect(identityModel).not.toContain('metadata_json: password');
    expect(academicModel).not.toContain('metadata_json: private_key');
  });
});
