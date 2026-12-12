import { Router } from 'express';
import { handleAuditRequest } from '../controllers/audit.controller';

export const auditRoutes = Router();

auditRoutes.get('/audit', handleAuditRequest);
