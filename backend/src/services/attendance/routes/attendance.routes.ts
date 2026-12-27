import { Router } from 'express';
import { requireStudent } from '../../identity/middleware/student-auth.middleware';
import {
  createAttendanceChallenge,
  getAttendanceHistory,
  handleAttendanceRequest,
  verifyAttendance,
} from '../controllers/attendance.controller';
import { requireCampusNetworkForOfflineSync } from '../middleware/campus-network.middleware';

export const attendanceRoutes = Router();

attendanceRoutes.post('/attendance/challenges', requireStudent, createAttendanceChallenge);
attendanceRoutes.post(
  '/attendance/verify',
  requireStudent,
  requireCampusNetworkForOfflineSync,
  verifyAttendance,
);
attendanceRoutes.patch('/attendance/:id/review', handleAttendanceRequest);
attendanceRoutes.post('/attendance/manual-exception', handleAttendanceRequest);
attendanceRoutes.get('/attendance/history', requireStudent, getAttendanceHistory);
