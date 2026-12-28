import { plannedOperation } from '../../openapi/operation';

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
    },
  },
});

export const sessionsOpenApiPaths = {
  '/sessions': {
    post: {
      tags: ['Sessions'],
      operationId: 'createSession',
      summary: 'Open an attendance session',
      description:
        'Opens a session for an active lecturer assigned to the course, in a lecture hall chosen from `GET /lecture-halls`. The server copies the hall\'s centre point and geofence radius into the session; later edits to the hall do not change it. Check-ins are checked against the Wi-Fi networks linked to the hall.',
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
              required: ['course_id', 'hall_id'],
              properties: {
                course_id: { type: 'string', pattern: '^[1-9][0-9]*$', example: '1' },
                hall_id: { type: 'string', pattern: '^[1-9][0-9]*$', example: '1' },
              },
            },
          },
        },
      },
      responses: {
        '201': {
          description: 'Attendance session opened.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['session'],
                properties: {
                  session: {
                    type: 'object',
                    required: [
                      'id',
                      'course_id',
                      'staff_id',
                      'hall_id',
                      'hall_name',
                      'room_lat',
                      'room_lng',
                      'geofence_radius_m',
                      'wifi_subnet',
                      'status',
                    ],
                    properties: {
                      id: { type: 'string' },
                      course_id: { type: 'string' },
                      staff_id: { type: 'string' },
                      hall_id: { type: 'string' },
                      hall_name: { type: 'string' },
                      room_lat: { type: 'number', description: 'Copied from the hall.' },
                      room_lng: { type: 'number', description: 'Copied from the hall.' },
                      geofence_radius_m: { type: 'integer', description: 'Copied from the hall.' },
                      wifi_subnet: {
                        type: 'string',
                        nullable: true,
                        description: 'Always null for hall-based sessions; the hall\'s networks apply.',
                      },
                      status: { type: 'string', enum: ['OPEN'] },
                    },
                  },
                },
              },
            },
          },
        },
        '400': errorResponse('`INVALID_SESSION_INPUT`: send only a valid course_id and hall_id.'),
        '401': errorResponse('A valid lecturer bearer token is required.'),
        '403': errorResponse('`COURSE_ASSIGNMENT_REQUIRED`: the caller is not an active lecturer assigned to this course.'),
        '404': errorResponse('`LECTURE_HALL_NOT_FOUND`: the hall does not exist or is not active.'),
      },
    },
  },
  '/sessions/{id}/qr-token': {
    post: {
      tags: ['Sessions'],
      operationId: 'createQrToken',
      summary: 'Issue a rotating QR token',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'LECTURER',
      'x-implementation-status': 'implemented',
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[1-9][0-9]*$' },
        },
      ],
      responses: {
        '200': {
          description: 'An EdDSA-signed QR token valid for 20 seconds.',
          headers: {
            'Cache-Control': {
              schema: { type: 'string', enum: ['no-store'] },
            },
          },
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['qr_token'],
                properties: {
                  qr_token: {
                    type: 'object',
                    required: ['token', 'token_id', 'expires_at', 'expires_in'],
                    properties: {
                      token: { type: 'string' },
                      token_id: { type: 'string', format: 'uuid' },
                      expires_at: { type: 'string', format: 'date-time' },
                      expires_in: { type: 'integer', enum: [20] },
                    },
                  },
                },
              },
            },
          },
        },
        '400': { description: 'The session ID or request body is invalid.' },
        '401': { description: 'A valid lecturer bearer token is required.' },
        '403': { description: 'LECTURER access is required.' },
        '404': { description: 'The owned session was not found.' },
        '409': { description: 'The session is not open.' },
        '503': { description: 'QR signing keys are not configured.' },
      },
    },
  },
  '/sessions/{id}/close': {
    patch: {
      tags: ['Sessions'],
      operationId: 'closeSession',
      summary: 'Close an attendance session',
      description:
        'Closes only a session owned by the authenticated lecturer. The server close timestamp anchors the offline-sync windows.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'LECTURER',
      'x-implementation-status': 'implemented',
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[1-9][0-9]*$' },
        },
      ],
      responses: {
        '200': { description: 'The session has been closed.' },
        '400': { description: 'The session ID or request body is invalid.' },
        '401': { description: 'A valid lecturer bearer token is required.' },
        '403': { description: 'LECTURER access is required.' },
        '404': { description: 'The owned session was not found.' },
        '409': { description: 'The session is already closed.' },
      },
    },
  },
  '/sessions/qr-signing-keys': {
    get: {
      tags: ['Sessions'],
      operationId: 'getQrSigningKeys',
      summary: 'Get public QR token verification keys',
      description:
        'Returns active and configured previous Ed25519 public keys. Private signing key material is never returned.',
      'x-implementation-status': 'implemented',
      responses: {
        '200': {
          description: 'The public QR verification keys.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['keys'],
                properties: {
                  keys: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['kid', 'kty', 'crv', 'x', 'alg', 'use'],
                      properties: {
                        kid: { type: 'string' },
                        kty: { type: 'string', enum: ['OKP'] },
                        crv: { type: 'string', enum: ['Ed25519'] },
                        x: { type: 'string' },
                        alg: { type: 'string', enum: ['EdDSA'] },
                        use: { type: 'string', enum: ['sig'] },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '503': { description: 'QR signing keys are not configured.' },
      },
    },
  },
  '/sessions/{id}/attendance': {
    get: {
      ...plannedOperation(
        'Sessions',
        'getSessionAttendance',
        'Get session attendance',
        'LECTURER_OWNER_OR_ADMIN',
        'id',
      ),
      'x-contract-status': 'approved',
      description:
        'Returns joined student details and verification outcomes for the session. Only the owning lecturer, ADMIN, or SUPER_ADMIN may access it; raw GPS/Wi-Fi identifiers and audit metadata are excluded.',
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[1-9][0-9]*$' },
        },
        {
          name: 'limit',
          in: 'query',
          required: false,
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
        },
        {
          name: 'offset',
          in: 'query',
          required: false,
          schema: { type: 'integer', minimum: 0, default: 0 },
        },
      ],
      responses: {
        '200': {
          description: 'The paginated attendance roster.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AttendancePage' },
            },
          },
        },
        '400': errorResponse('The session ID or pagination parameters are invalid.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('The caller is not the session owner or an authorized administrator.'),
        '404': errorResponse('The session was not found.'),
        '501': errorResponse('Session attendance roster is not implemented.'),
      },
    },
  },
};
