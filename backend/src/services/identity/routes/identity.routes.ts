import { Router } from 'express';
import {
  createStaff,
  createStudentBiometricLoginChallenge,
  deleteStudent,
  getStudent,
  getStudentProfile,
  handleIdentityRequest,
  listStaff,
  listStudents,
  loginStudent,
  loginStudentWithBiometrics,
  loginStaff,
  registerStudent,
} from '../controllers/identity.controller';
import { requireStaffRoles } from '../middleware/staff-auth.middleware';
import { requireStudent } from '../middleware/student-auth.middleware';

export const identityRoutes = Router();

identityRoutes.post('/auth/student/register', registerStudent);
identityRoutes.post('/auth/student/login', loginStudent);
identityRoutes.post(
  '/auth/student/biometric/challenge',
  createStudentBiometricLoginChallenge,
);
identityRoutes.post(
  '/auth/student/biometric/login',
  loginStudentWithBiometrics,
);
identityRoutes.get('/auth/student/me', requireStudent, getStudentProfile);
identityRoutes.get('/students', requireStaffRoles('SUPER_ADMIN'), listStudents);
identityRoutes.get(
  '/students/:matricule_number',
  requireStaffRoles('SUPER_ADMIN'),
  getStudent,
);
identityRoutes.delete(
  '/students/:matricule_number',
  requireStaffRoles('SUPER_ADMIN'),
  deleteStudent,
);
identityRoutes.post('/auth/login', loginStaff);
identityRoutes.get('/staff', requireStaffRoles('SUPER_ADMIN'), listStaff);
identityRoutes.post('/staff', requireStaffRoles('ADMIN', 'SUPER_ADMIN'), createStaff);
identityRoutes.patch(
  '/staff/:staff_id/role',
  requireStaffRoles('SUPER_ADMIN'),
  handleIdentityRequest,
);
