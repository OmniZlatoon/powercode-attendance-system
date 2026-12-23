import { Router } from 'express';
import { requireStaffRoles } from '../../identity/middleware/staff-auth.middleware';
import { requireStudent } from '../../identity/middleware/student-auth.middleware';
import {
  createDeviceChallenge,
  registerDevice,
  revokeDevice,
} from '../controllers/devices.controller';

export const devicesRoutes = Router();

devicesRoutes.post('/biometric/devices/challenge', requireStudent, createDeviceChallenge);
devicesRoutes.post('/biometric/devices', requireStudent, registerDevice);
devicesRoutes.delete(
  '/biometric/devices/:id',
  requireStaffRoles('ADMIN', 'SUPER_ADMIN'),
  revokeDevice,
);
