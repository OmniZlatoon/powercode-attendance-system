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
    post: {
      ...plannedOperation(
        'Attendance',
        'verifyAttendance',
        'Verify an attendance submission',
        'STUDENT',
      ),
      description:
        'The attendance verification flow is not implemented. Offline campus-sync submissions are first restricted to requests whose server-observed source IP is inside the configured campus CIDRs.',
      responses: {
        '401': { description: 'Authentication is required.' },
        '403': { description: 'Offline sync requires a request from the approved campus network.' },
        '501': { description: 'The attendance verification flow is not implemented.' },
        '503': { description: 'The campus network baseline is not configured.' },
      },
    },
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
