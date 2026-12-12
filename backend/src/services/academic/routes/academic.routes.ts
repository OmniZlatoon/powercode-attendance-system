import { Router } from 'express';
import { notImplemented } from '../../../middleware/not-implemented.controller';
import { getDepartments } from '../controllers/academic.controller';

export const academicRoutes = Router();

academicRoutes.get('/departments', getDepartments);
academicRoutes.post('/departments', notImplemented);
academicRoutes.get('/courses', notImplemented);
academicRoutes.post('/courses', notImplemented);
