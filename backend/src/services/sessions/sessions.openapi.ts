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
