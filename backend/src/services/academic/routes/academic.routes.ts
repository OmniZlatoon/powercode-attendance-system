import { Router } from 'express';
import {
  requireStaffOrStudent,
  requireStaffRoles,
} from '../../identity/middleware/staff-auth.middleware';
import {
  assignLecturerController,
  createCourseController,
  createDepartmentController,
  getCourses,
  getDepartments,
  removeLecturerController,
} from '../controllers/academic.controller';

export const academicRoutes = Router();

academicRoutes.get('/departments', getDepartments);
academicRoutes.post(
  '/departments',
  requireStaffRoles('ADMIN', 'SUPER_ADMIN'),
  createDepartmentController,
);
academicRoutes.get('/courses', requireStaffOrStudent(), getCourses);
academicRoutes.post(
  '/courses',
  requireStaffRoles('SUPER_ADMIN'),
  createCourseController,
);
academicRoutes.post(
  '/courses/:course_id/lecturers/:staff_id',
  requireStaffRoles('SUPER_ADMIN'),
  assignLecturerController,
);
academicRoutes.delete(
  '/courses/:course_id/lecturers/:staff_id',
  requireStaffRoles('SUPER_ADMIN'),
  removeLecturerController,
);
