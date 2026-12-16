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
    post: {
      tags: ['Identity'],
      operationId: 'registerStudent',
      summary: 'Register a student account',
      description:
        'Creates a student account and generates a yearly LMUI matricule. Registration does not issue an access token; the student signs in after device-binding onboarding.',
      security: [],
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['fullname', 'email', 'password', 'department_id', 'level'],
              properties: {
                fullname: { type: 'string', minLength: 1, maxLength: 150 },
                email: { type: 'string', format: 'email', maxLength: 255 },
                password: { type: 'string', minLength: 12, maxLength: 1024 },
                department_id: {
                  type: 'string',
                  pattern: '^[1-9][0-9]*$',
                  description: 'Department ID returned by GET /api/departments.',
                },
                level: { type: 'integer', enum: [200, 300, 400, 600] },
              },
            },
          },
        },
      },
      responses: {
        '201': {
          description: 'Student account created with a generated matricule.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['student'],
                properties: {
                  student: {
                    type: 'object',
                    required: [
                      'matricule_number',
                      'fullname',
                      'email',
                      'department_id',
                      'department_name',
                      'level',
                    ],
                    properties: {
                      matricule_number: {
                        type: 'string',
                        pattern: '^LMUI-[0-9]{2}-[0-9]{4}$',
                      },
                      fullname: { type: 'string' },
                      email: { type: 'string', format: 'email' },
                      department_id: { type: 'string' },
                      department_name: { type: 'string' },
                      level: { type: 'integer', enum: [200, 300, 400, 600] },
                    },
                  },
                },
              },
            },
          },
        },
        '400': { description: 'The request or department is invalid.' },
        '409': { description: 'A student account with this email already exists.' },
        '503': { description: 'The annual matricule range is exhausted.' },
      },
    },
  },
  '/auth/student/login': {
    post: {
      tags: ['Identity'],
      operationId: 'loginStudent',
      summary: 'Authenticate a student',
      description:
        'Accepts a student matricule number or university email plus password and returns a short-lived student-scoped JWT.',
      security: [],
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['identifier', 'password'],
              properties: {
                identifier: {
                  type: 'string',
                  minLength: 1,
                  maxLength: 255,
                  description: 'Student matricule number or university email.',
                },
                password: { type: 'string', minLength: 1, maxLength: 1024 },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Student authenticated and a short-lived access token issued.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['access_token', 'token_type', 'expires_in', 'student'],
                properties: {
                  access_token: { type: 'string' },
                  token_type: { type: 'string', enum: ['Bearer'] },
                  expires_in: { type: 'integer', example: 900 },
                  student: { $ref: '#/components/schemas/StudentProfile' },
                },
              },
            },
          },
        },
        '400': { description: 'The login request is malformed.' },
        '401': { description: 'The student identifier or password is incorrect.' },
      },
    },
  },
  '/auth/student/me': {
    get: {
      tags: ['Identity'],
      operationId: 'getStudentProfile',
      summary: 'Get the authenticated student profile',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STUDENT',
      'x-implementation-status': 'implemented',
      responses: {
        '200': {
          description: 'The authenticated student profile.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['student'],
                properties: {
                  student: { $ref: '#/components/schemas/StudentProfile' },
                },
              },
            },
          },
        },
        '401': { description: 'The student token is missing, invalid, or the account is unavailable.' },
        '403': { description: 'A student token is required.' },
      },
    },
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
