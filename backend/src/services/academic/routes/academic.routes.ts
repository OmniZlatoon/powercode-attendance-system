import { Router } from 'express';
import {
  requireStaffOrStudent,
  requireStaffRoles,
} from '../../identity/middleware/staff-auth.middleware';
import {
  assignLecturerController,
  createCourseController,
  createDepartmentController,
  deleteCourseController,
  getCourseController,
  getCourses,
  getDepartments,
  listCourseLecturersController,
  removeLecturerController,
  updateCourseController,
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
academicRoutes.get(
  '/courses/:course_id',
  requireStaffRoles('ADMIN', 'SUPER_ADMIN'),
  getCourseController,
);
academicRoutes.patch(
  '/courses/:course_id',
  requireStaffRoles('SUPER_ADMIN'),
  updateCourseController,
);
academicRoutes.delete(
  '/courses/:course_id',
  requireStaffRoles('SUPER_ADMIN'),
  deleteCourseController,
);
academicRoutes.get(
  '/courses/:course_id/lecturers',
  requireStaffRoles('ADMIN', 'SUPER_ADMIN'),
  listCourseLecturersController,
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
