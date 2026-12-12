import { plannedOperation } from '../../openapi/operation';

export const sessionsOpenApiPaths = {
  '/sessions': {
    post: plannedOperation('Sessions', 'createSession', 'Open an attendance session', 'LECTURER'),
  },
  '/sessions/{id}/qr-token': {
    post: plannedOperation('Sessions', 'createQrToken', 'Issue a rotating QR token', 'LECTURER', 'id'),
  },
  '/sessions/{id}/close': {
    patch: plannedOperation('Sessions', 'closeSession', 'Close an attendance session', 'LECTURER', 'id'),
  },
  '/sessions/{id}/attendance': {
    get: plannedOperation(
      'Sessions',
      'getSessionAttendance',
      'Get session attendance',
      'LECTURER_OWNER_OR_ADMIN',
      'id',
    ),
  },
};
