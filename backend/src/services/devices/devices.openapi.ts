export const devicesOpenApiPaths = {
  '/biometric/devices/me': {
    get: {
      tags: ['Devices'],
      operationId: 'getCurrentStudentDevice',
      summary: "Get the authenticated student's active device",
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STUDENT',
      'x-implementation-status': 'implemented',
      responses: {
        '200': {
          description: 'The active device, or null when the student has not enrolled one.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['device'],
                properties: {
                  device: {
                    oneOf: [
                      {
                        type: 'object',
                        required: ['id', 'platform', 'key_id', 'status'],
                        properties: {
                          id: { type: 'string', pattern: '^[1-9][0-9]*$' },
                          platform: { type: 'string', enum: ['ANDROID', 'IOS'] },
                          key_id: { type: 'string', pattern: '^[a-f0-9]{64}$' },
                          status: { type: 'string', enum: ['ACTIVE'] },
                        },
                      },
                      { type: 'null' },
                    ],
                  },
                },
              },
            },
          },
        },
        '401': { description: 'A valid student bearer token is required.' },
      },
    },
  },
  '/biometric/devices/challenge': {
    post: {
      tags: ['Devices'],
      operationId: 'createDeviceChallenge',
      summary: 'Create a device enrollment challenge',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STUDENT',
      'x-implementation-status': 'implemented',
      responses: {
        '201': {
          description:
            'A student-bound, five-minute enrollment challenge used to prove possession of the proposed signing key.',
          headers: {
            'Cache-Control': {
              schema: { type: 'string', enum: ['no-store'] },
            },
          },
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['challenge_id', 'challenge', 'expires_at'],
                properties: {
                  challenge_id: { type: 'string', format: 'uuid' },
                  challenge: { type: 'string', minLength: 43, maxLength: 43 },
                  expires_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        '401': { description: 'A valid student bearer token is required.' },
        '409': {
          description:
            'The student already has an active device; challenge issuance is limited to unenrolled students.',
        },
      },
    },
  },
  '/biometric/devices': {
    get: {
      tags: ['Devices'],
      operationId: 'listEnrolledDevices',
      summary: 'List enrolled student devices for revocation',
      description:
        'Returns device IDs and student/device status details for SUPER_ADMIN review. Public-key material and key identifiers are not returned.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '200': {
          description: 'Enrolled devices, with active devices listed first.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['devices'],
                properties: {
                  devices: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: [
                        'id',
                        'matricule_number',
                        'fullname',
                        'platform',
                        'status',
                        'created_at',
                        'revoked_at',
                      ],
                      properties: {
                        id: { type: 'string', pattern: '^[1-9][0-9]*$' },
                        matricule_number: { type: 'string' },
                        fullname: { type: 'string' },
                        platform: { type: 'string', enum: ['ANDROID', 'IOS'] },
                        status: {
                          type: 'string',
                          enum: ['ACTIVE', 'INVALIDATED', 'REVOKED', 'UNSUPPORTED'],
                        },
                        created_at: { type: 'string', format: 'date-time' },
                        revoked_at: {
                          oneOf: [
                            { type: 'string', format: 'date-time' },
                            { type: 'null' },
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '401': { description: 'A valid staff bearer token is required.' },
        '403': { description: 'SUPER_ADMIN access is required.' },
      },
    },
    post: {
      tags: ['Devices'],
      operationId: 'registerDevice',
      summary: 'Register a biometric device',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STUDENT',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              required: [
                'challenge_id',
                'challenge',
                'platform',
                'key_id',
                'public_key_format',
                'public_key',
                'proof_signature',
              ],
              properties: {
                challenge_id: { type: 'string', format: 'uuid' },
                challenge: {
                  type: 'string',
                  minLength: 43,
                  maxLength: 43,
                  description: 'The 32-byte server challenge, base64url encoded.',
                },
                platform: { type: 'string', enum: ['ANDROID', 'IOS'] },
                key_id: { type: 'string', pattern: '^[a-f0-9]{64}$' },
                public_key_format: { type: 'string', enum: ['SPKI_DER_BASE64'] },
                public_key: { type: 'string', maxLength: 8192 },
                proof_signature: {
                  type: 'string',
                  minLength: 12,
                  maxLength: 128,
                  description:
                    'Base64 DER ECDSA P-256 signature over the UTF-8 enrollment transcript, produced through a fresh biometric-only native key operation.',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description:
            'Idempotent success when this same active public key was already registered.',
        },
        '400': { description: 'The device registration request is invalid.' },
        '401': { description: 'A valid student bearer token is required.' },
        '409': {
          description:
            'The challenge is expired, consumed, or the student already has an active device.',
        },
        '422': { description: 'The challenge-bound key proof is invalid.' },
        '201': {
          description: 'The challenge-bound public key has been registered and audited.',
        },
      },
    },
  },
  '/biometric/devices/{id}': {
    delete: {
      tags: ['Devices'],
      operationId: 'revokeDevice',
      summary: 'Delete a biometric device binding',
      description:
        'Physically deletes the device binding so its key ID can be registered again. Immutable audit events are retained with the deleted device ID as historical data.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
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
          description: 'The device binding was deleted and its deletion was audited.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['device'],
                properties: {
                  device: {
                    type: 'object',
                    required: ['id', 'deleted', 'invalidated_attendance_challenges'],
                    properties: {
                      id: { type: 'string', pattern: '^[1-9][0-9]*$' },
                      deleted: { type: 'boolean', enum: [true] },
                      invalidated_attendance_challenges: {
                        type: 'integer',
                        minimum: 0,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '401': { description: 'A valid staff bearer token is required.' },
        '403': { description: 'ADMIN or SUPER_ADMIN access is required.' },
        '404': { description: 'The device was not found.' },
      },
    },
  },
};
