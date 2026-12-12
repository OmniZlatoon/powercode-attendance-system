import { Router } from 'express';
import { handleDeviceRequest } from '../controllers/devices.controller';

export const devicesRoutes = Router();

devicesRoutes.post('/biometric/devices/challenge', handleDeviceRequest);
devicesRoutes.post('/biometric/devices', handleDeviceRequest);
devicesRoutes.delete('/biometric/devices/:id', handleDeviceRequest);
