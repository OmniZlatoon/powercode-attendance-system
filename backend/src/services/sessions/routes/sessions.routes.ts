import { Router } from 'express';
import { requireStaffRoles } from '../../identity/middleware/staff-auth.middleware';
import { createSession } from '../controllers/sessions.controller';
import { notImplemented } from '../../../middleware/not-implemented.controller';

export const sessionsRoutes = Router();

sessionsRoutes.post('/sessions', requireStaffRoles('LECTURER'), createSession);
sessionsRoutes.post('/sessions/:id/qr-token', notImplemented);
sessionsRoutes.patch('/sessions/:id/close', notImplemented);
sessionsRoutes.get('/sessions/:id/attendance', notImplemented);
