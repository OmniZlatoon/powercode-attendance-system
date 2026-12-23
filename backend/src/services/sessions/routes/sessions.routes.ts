import { Router } from 'express';
import { requireStaffRoles } from '../../identity/middleware/staff-auth.middleware';
import {
  closeSession,
  createQrToken,
  createSession,
  getQrSigningKeys,
} from '../controllers/sessions.controller';
import { notImplemented } from '../../../middleware/not-implemented.controller';

export const sessionsRoutes = Router();

sessionsRoutes.post('/sessions', requireStaffRoles('LECTURER'), createSession);
sessionsRoutes.get('/sessions/qr-signing-keys', getQrSigningKeys);
sessionsRoutes.post('/sessions/:id/qr-token', requireStaffRoles('LECTURER'), createQrToken);
sessionsRoutes.patch('/sessions/:id/close', requireStaffRoles('LECTURER'), closeSession);
sessionsRoutes.get('/sessions/:id/attendance', notImplemented);
