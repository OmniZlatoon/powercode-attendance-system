export const devicesOpenApiPaths = {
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
            'A student-bound, five-minute enrollment challenge. Registration returns 503 until platform attestation trust configuration is complete.',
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
      },
    },
  },
  '/biometric/devices': {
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
                'attestation_object',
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
                attestation_key_id: {
                  type: 'string',
                  pattern: '^[A-Za-z0-9_-]{43}$',
                  description: 'Required for iOS App Attest; omitted for Android.',
                },
                attestation_object: {
                  type: 'string',
                  maxLength: 87384,
                  description:
                    'Base64url JSON certificate chain for Android or CBOR App Attest object for iOS.',
                },
              },
            },
          },
        },
      },
      responses: {
        '400': { description: 'The device registration request is invalid.' },
        '401': { description: 'A valid student bearer token is required.' },
        '409': {
          description:
            'The challenge is expired, consumed, or the student already has an active device.',
        },
        '422': { description: 'The device attestation could not be verified.' },
        '201': {
          description: 'The verified device has been registered and audited.',
        },
        '503': {
          description:
            'Enrollment is unavailable because platform attestation trust configuration is missing or stale.',
        },
      },
    },
  },
  '/biometric/devices/{id}': {
    delete: {
      tags: ['Devices'],
      operationId: 'revokeDevice',
      summary: 'Revoke an active biometric device',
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
        '200': { description: 'The active device has been revoked.' },
        '401': { description: 'A valid staff bearer token is required.' },
        '403': { description: 'ADMIN or SUPER_ADMIN access is required.' },
        '404': { description: 'The device was not found.' },
        '409': { description: 'Only an active device can be revoked.' },
      },
    },
  },
};
