import { Router } from 'express';
import {
  createStaff,
  handleIdentityRequest,
  loginStaff,
} from '../controllers/identity.controller';
import { requireStaffRoles } from '../middleware/staff-auth.middleware';

export const identityRoutes = Router();

identityRoutes.post('/auth/student/register', handleIdentityRequest);
identityRoutes.post('/auth/student/login', handleIdentityRequest);
identityRoutes.post('/auth/login', loginStaff);
identityRoutes.get('/staff', requireStaffRoles('SUPER_ADMIN'), handleIdentityRequest);
identityRoutes.post('/staff', requireStaffRoles('ADMIN', 'SUPER_ADMIN'), createStaff);
identityRoutes.patch(
  '/staff/:staff_id/role',
  requireStaffRoles('SUPER_ADMIN'),
  handleIdentityRequest,
);
