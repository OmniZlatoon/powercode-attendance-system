import { Router } from 'express';
import {
  createStaff,
  getStudentProfile,
  handleIdentityRequest,
  loginStudent,
  loginStaff,
  registerStudent,
} from '../controllers/identity.controller';
import { requireStaffRoles } from '../middleware/staff-auth.middleware';
import { requireStudent } from '../middleware/student-auth.middleware';

export const identityRoutes = Router();

identityRoutes.post('/auth/student/register', registerStudent);
identityRoutes.post('/auth/student/login', loginStudent);
identityRoutes.get('/auth/student/me', requireStudent, getStudentProfile);
identityRoutes.post('/auth/login', loginStaff);
identityRoutes.get('/staff', requireStaffRoles('SUPER_ADMIN'), handleIdentityRequest);
identityRoutes.post('/staff', requireStaffRoles('ADMIN', 'SUPER_ADMIN'), createStaff);
identityRoutes.patch(
  '/staff/:staff_id/role',
  requireStaffRoles('SUPER_ADMIN'),
  handleIdentityRequest,
);
