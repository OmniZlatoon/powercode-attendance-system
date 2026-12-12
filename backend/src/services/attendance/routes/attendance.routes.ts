import { Router } from 'express';
import { handleAttendanceRequest } from '../controllers/attendance.controller';

export const attendanceRoutes = Router();

attendanceRoutes.post('/attendance/challenges', handleAttendanceRequest);
attendanceRoutes.post('/attendance/verify', handleAttendanceRequest);
attendanceRoutes.patch('/attendance/:id/review', handleAttendanceRequest);
attendanceRoutes.post('/attendance/manual-exception', handleAttendanceRequest);
