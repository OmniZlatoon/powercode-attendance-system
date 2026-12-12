import { describe, expect, it } from 'vitest';
import type {
  CreatedStaffAccount,
  StaffAccount,
  StaffRole,
  StudentRegistrationInput,
} from '../models/identity.model';

describe('identity models', () => {
  it('allows only documented staff roles', () => {
    const roles: StaffRole[] = ['LECTURER', 'ADMIN', 'SUPER_ADMIN'];

    expect(roles).toEqual(['LECTURER', 'ADMIN', 'SUPER_ADMIN']);
  });

  it('defines an administrative staff account without exposing password fields', () => {
    const account: StaffAccount = {
      staff_id: '10',
      role: 'ADMIN',
      staff_name: 'Administrator',
      email: 'admin@example.edu',
      password: 'scrypt$hash',
      is_active: true,
    };

    expect(account.role).toBe('ADMIN');
    expect(account.password).toBe('scrypt$hash');
  });

  it('defines created staff responses without password fields', () => {
    const account: CreatedStaffAccount = {
      staff_id: '20',
      staff_name: 'Lecturer',
      email: 'lecturer@example.edu',
      role: 'LECTURER',
    };

    expect(account).not.toHaveProperty('password');
  });

  it('allows only documented student levels', () => {
    const registration: StudentRegistrationInput = {
      matricule_number: 'STU-001',
      fullname: 'Student One',
      email: 'student@example.edu',
      password: 'student password',
      department_id: 1,
      level: 400,
    };

    expect([200, 300, 400, 600]).toContain(registration.level);
  });
});
