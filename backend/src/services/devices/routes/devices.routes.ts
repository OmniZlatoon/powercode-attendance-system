import { Router } from 'express';
import { requireStaffRoles } from '../../identity/middleware/staff-auth.middleware';
import { requireStudent } from '../../identity/middleware/student-auth.middleware';
import {
  createDeviceChallenge,
  getCurrentStudentDevice,
  listEnrolledDevices,
  registerDevice,
  revokeDevice,
} from '../controllers/devices.controller';

export const devicesRoutes = Router();

devicesRoutes.post('/biometric/devices/challenge', requireStudent, createDeviceChallenge);
devicesRoutes.get('/biometric/devices/me', requireStudent, getCurrentStudentDevice);
devicesRoutes.get(
  '/biometric/devices',
  requireStaffRoles('SUPER_ADMIN'),
  listEnrolledDevices,
);
devicesRoutes.post('/biometric/devices', requireStudent, registerDevice);
devicesRoutes.delete(
  '/biometric/devices/:id',
  requireStaffRoles('ADMIN', 'SUPER_ADMIN'),
  revokeDevice,
);
