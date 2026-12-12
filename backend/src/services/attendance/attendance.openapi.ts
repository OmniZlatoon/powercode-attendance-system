import { plannedOperation } from '../../openapi/operation';

export const attendanceOpenApiPaths = {
  '/attendance/challenges': {
    post: plannedOperation(
      'Attendance',
      'createAttendanceChallenge',
      'Create an online attendance challenge',
      'STUDENT',
    ),
  },
  '/attendance/verify': {
    post: plannedOperation(
      'Attendance',
      'verifyAttendance',
      'Verify an attendance submission',
      'STUDENT',
    ),
  },
  '/attendance/{id}/review': {
    patch: plannedOperation(
      'Attendance',
      'reviewAttendance',
      'Review a flagged attendance record',
      'LECTURER',
      'id',
    ),
  },
  '/attendance/manual-exception': {
    post: plannedOperation(
      'Attendance',
      'createManualException',
      'Record a manual attendance exception',
      'ADMIN_OR_SUPER_ADMIN',
    ),
  },
};
