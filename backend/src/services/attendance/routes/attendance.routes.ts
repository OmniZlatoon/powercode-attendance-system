import { Router } from 'express';
import { handleAttendanceRequest } from '../controllers/attendance.controller';
import { requireCampusNetworkForOfflineSync } from '../middleware/campus-network.middleware';

export const attendanceRoutes = Router();

attendanceRoutes.post('/attendance/challenges', handleAttendanceRequest);
attendanceRoutes.post(
  '/attendance/verify',
  requireCampusNetworkForOfflineSync,
  handleAttendanceRequest,
);
attendanceRoutes.patch('/attendance/:id/review', handleAttendanceRequest);
attendanceRoutes.post('/attendance/manual-exception', handleAttendanceRequest);
attendanceRoutes.get('/attendance/history', handleAttendanceRequest);
