import { Router } from 'express';
import { handleSessionRequest } from '../controllers/sessions.controller';

export const sessionsRoutes = Router();

sessionsRoutes.post('/sessions', handleSessionRequest);
sessionsRoutes.post('/sessions/:id/qr-token', handleSessionRequest);
sessionsRoutes.patch('/sessions/:id/close', handleSessionRequest);
sessionsRoutes.get('/sessions/:id/attendance', handleSessionRequest);
