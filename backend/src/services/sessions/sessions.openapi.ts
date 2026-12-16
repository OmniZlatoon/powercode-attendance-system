import { plannedOperation } from '../../openapi/operation';

export const sessionsOpenApiPaths = {
  '/sessions': {
    post: {
      tags: ['Sessions'],
      operationId: 'createSession',
      summary: 'Open an attendance session',
      description:
        'Creates a session for an active lecturer assigned to the course. The room Wi-Fi subnet must be contained in the configured campus baseline.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'LECTURER',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              required: [
                'course_id',
                'room_lat',
                'room_lng',
                'geofence_radius_m',
                'wifi_subnet',
              ],
              properties: {
                course_id: { type: 'string', pattern: '^[1-9][0-9]*$' },
                room_lat: { type: 'number', minimum: -90, maximum: 90 },
                room_lng: { type: 'number', minimum: -180, maximum: 180 },
                geofence_radius_m: { type: 'integer', minimum: 30, maximum: 50 },
                wifi_subnet: { type: 'string', example: 'Replace with surveyed subnet' },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Attendance session created.' },
        '400': { description: 'The request fields or Wi-Fi subnet are invalid.' },
        '401': { description: 'A valid lecturer bearer token is required.' },
        '403': { description: 'The caller is not an authorized lecturer for this course.' },
        '422': { description: 'The Wi-Fi subnet is outside the approved campus networks.' },
        '503': { description: 'The campus network baseline is not configured.' },
      },
    },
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
