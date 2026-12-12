import { plannedOperation } from '../../openapi/operation';

export const identityOpenApiPaths = {
  '/auth/login': {
    post: {
      tags: ['Identity'],
      operationId: 'loginStaff',
      summary: 'Authenticate lecturer or staff administrator',
      description:
        'Authenticates LECTURER, ADMIN, or SUPER_ADMIN accounts. Valid student credentials are rejected with HTTP 403.',
      security: [],
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password'],
              additionalProperties: false,
              properties: {
                email: { type: 'string', format: 'email', maxLength: 255 },
                password: { type: 'string', minLength: 1, maxLength: 1024 },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Staff authenticated and a short-lived access token issued.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['access_token', 'token_type', 'expires_in', 'staff'],
                properties: {
                  access_token: { type: 'string' },
                  token_type: { type: 'string', enum: ['Bearer'] },
                  expires_in: { type: 'integer', example: 900 },
                  staff: {
                    type: 'object',
                    required: ['staff_id', 'staff_name', 'email', 'role'],
                    properties: {
                      staff_id: { type: 'string' },
                      staff_name: { type: 'string' },
                      email: { type: 'string', format: 'email' },
                      role: {
                        type: 'string',
                        enum: ['LECTURER', 'ADMIN', 'SUPER_ADMIN'],
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '400': { description: 'The login request is malformed.' },
        '401': { description: 'The email or password is incorrect, or the account is inactive.' },
        '403': { description: 'Valid student credentials cannot access lecturer-web.' },
        '500': { description: 'The authentication service is unavailable or misconfigured.' },
      },
    },
  },
  '/auth/student/register': {
    post: plannedOperation(
      'Identity',
      'registerStudent',
      'Register a student',
      'PUBLIC',
    ),
  },
  '/auth/student/login': {
    post: plannedOperation(
      'Identity',
      'loginStudent',
      'Authenticate a student',
      'PUBLIC',
    ),
  },
  '/staff': {
    get: plannedOperation('Identity', 'listStaff', 'List staff', 'SUPER_ADMIN'),
    post: {
      tags: ['Identity'],
      operationId: 'createStaff',
      summary: 'Create a staff account',
      description:
        'ADMIN may create LECTURER accounts only. SUPER_ADMIN may create LECTURER, ADMIN, or SUPER_ADMIN accounts.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['staff_name', 'email', 'password', 'role'],
              additionalProperties: false,
              properties: {
                staff_name: { type: 'string', minLength: 1, maxLength: 150 },
                email: { type: 'string', format: 'email', maxLength: 255 },
                password: { type: 'string', minLength: 1, maxLength: 1024 },
                role: {
                  type: 'string',
                  enum: ['LECTURER', 'ADMIN', 'SUPER_ADMIN'],
                },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Staff account created.' },
        '400': { description: 'The staff account details are invalid.' },
        '401': { description: 'Authentication is required.' },
        '403': { description: 'The creator is not permitted to create this staff role.' },
        '409': { description: 'A staff account with this email already exists.' },
        '500': { description: 'The staff account could not be created.' },
      },
    },
  },
  '/staff/{staff_id}/role': {
    patch: plannedOperation(
      'Identity',
      'updateStaffRole',
      'Update a staff role',
      'SUPER_ADMIN',
      'staff_id',
    ),
  },
};
