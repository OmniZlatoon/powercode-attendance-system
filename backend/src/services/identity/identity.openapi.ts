import { plannedOperation } from '../../openapi/operation';

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
    },
  },
});

export const identityOpenApiSchemas = {
  StudentAdminSummary: {
    type: 'object',
    additionalProperties: false,
    required: [
      'matricule_number',
      'fullname',
      'email',
      'department_id',
      'department_name',
      'level',
      'created_at',
    ],
    properties: {
      matricule_number: { type: 'string', pattern: '^LMUI-[0-9]{2}-[0-9]{4}$' },
      fullname: { type: 'string' },
      email: { type: 'string', format: 'email' },
      department_id: { type: 'string', pattern: '^[1-9][0-9]*$' },
      department_name: { type: 'string' },
      level: { type: 'integer', enum: [200, 300, 400, 600] },
      created_at: { type: 'string', format: 'date-time' },
    },
  },
  StudentAccountListPage: {
    type: 'object',
    additionalProperties: false,
    required: ['items', 'pagination'],
    properties: {
      items: {
        type: 'array',
        items: { $ref: '#/components/schemas/StudentAdminSummary' },
      },
      pagination: { $ref: '#/components/schemas/PageMetadata' },
    },
  },
  StudentAccountDeletionResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['student'],
    properties: {
      student: {
        type: 'object',
        additionalProperties: false,
        required: ['matricule_number', 'deleted', 'deleted_records'],
        properties: {
          matricule_number: {
            type: 'string',
            pattern: '^LMUI-[0-9]{2}-[0-9]{4}$',
          },
          deleted: { type: 'boolean', enum: [true] },
          deleted_records: {
            type: 'object',
            additionalProperties: false,
            required: [
              'devices',
              'enrollment_challenges',
              'biometric_login_challenges',
              'attendance_challenges',
              'attendance_records',
            ],
            properties: {
              devices: { type: 'integer', minimum: 0 },
              enrollment_challenges: { type: 'integer', minimum: 0 },
              biometric_login_challenges: { type: 'integer', minimum: 0 },
              attendance_challenges: { type: 'integer', minimum: 0 },
              attendance_records: { type: 'integer', minimum: 0 },
            },
          },
        },
      },
    },
  },
  StaffSummary: {
    type: 'object',
    additionalProperties: false,
    required: ['staff_id', 'staff_name', 'email', 'role', 'is_active', 'created_at'],
    properties: {
      staff_id: { type: 'string', pattern: '^[1-9][0-9]*$' },
      staff_name: { type: 'string' },
      email: { type: 'string', format: 'email' },
      role: { type: 'string', enum: ['LECTURER', 'ADMIN', 'SUPER_ADMIN'] },
      is_active: { type: 'boolean' },
      created_at: { type: 'string', format: 'date-time' },
    },
  },
  StaffListPage: {
    type: 'object',
    additionalProperties: false,
    required: ['items', 'pagination'],
    properties: {
      items: {
        type: 'array',
        items: { $ref: '#/components/schemas/StaffSummary' },
      },
      pagination: { $ref: '#/components/schemas/PageMetadata' },
    },
  },
  StaffRoleUpdateRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['role'],
    properties: {
      role: { type: 'string', enum: ['LECTURER', 'ADMIN', 'SUPER_ADMIN'] },
    },
  },
  StaffRoleUpdateResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['staff'],
    properties: {
      staff: { $ref: '#/components/schemas/StaffSummary' },
    },
  },
};

const pageParameters = [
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
];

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
  '/auth/student/biometric/challenge': {
    post: {
      tags: ['Identity'],
      operationId: 'createStudentBiometricLoginChallenge',
      summary: 'Create a biometric sign-in challenge',
      description:
        'Creates a short-lived challenge for the active device bound to the submitted student matricule. The response shape does not reveal whether an active device exists.',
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
              required: ['matricule_number'],
              properties: {
                matricule_number: {
                  type: 'string',
                  pattern: '^LMUI-[0-9]{2}-[0-9]{4}$',
                },
              },
            },
          },
        },
      },
      responses: {
        '201': {
          description:
            'A five-minute challenge. A challenge for an account without an active biometric device is not stored and cannot authenticate.',
          headers: {
            'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
          },
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['challenge_id', 'challenge', 'expires_at'],
                properties: {
                  challenge_id: { type: 'string', format: 'uuid' },
                  challenge: {
                    type: 'string',
                    minLength: 43,
                    maxLength: 43,
                  },
                  expires_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        '400': { description: 'The student matricule is invalid.' },
        '429': { description: 'The authentication rate limit was exceeded.' },
      },
    },
  },
  '/auth/student/biometric/login': {
    post: {
      tags: ['Identity'],
      operationId: 'loginStudentWithBiometrics',
      summary: 'Authenticate a student with a registered biometric device',
      description:
        'Verifies a one-time challenge signature using the public key of the student’s active device and issues the same short-lived session as password login. The native app must produce the signature after biometric-only OS authentication; no device credential fallback is used. The server verifies key possession, not local biometric enforcement or hardware backing.',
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
              required: [
                'matricule_number',
                'challenge_id',
                'challenge',
                'proof_signature',
              ],
              properties: {
                matricule_number: {
                  type: 'string',
                  pattern: '^LMUI-[0-9]{2}-[0-9]{4}$',
                },
                challenge_id: { type: 'string', format: 'uuid' },
                challenge: {
                  type: 'string',
                  minLength: 43,
                  maxLength: 43,
                },
                proof_signature: {
                  type: 'string',
                  minLength: 12,
                  maxLength: 128,
                  description:
                    'Standard Base64 DER ECDSA P-256 signature over the UTF-8 biometric-login transcript.',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Student authenticated and a short-lived session issued.',
          headers: {
            'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
          },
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
        '400': { description: 'The biometric sign-in request is malformed.' },
        '401': {
          description:
            'The challenge, active device, or proof is invalid, expired, consumed, or unavailable.',
        },
        '429': { description: 'The authentication rate limit was exceeded.' },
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
    get: {
      tags: ['Identity'],
      operationId: 'listStaff',
      summary: 'List staff',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      'x-contract-status': 'approved',
      description:
        'Returns staff account metadata without password or credential fields, ordered by name. Only SUPER_ADMIN may list staff. Use `role=LECTURER` to find the `staff_id` to assign to a course.',
      parameters: [
        ...pageParameters,
        {
          name: 'role',
          in: 'query',
          required: false,
          description: 'Only return staff with this role.',
          schema: { type: 'string', enum: ['LECTURER', 'ADMIN', 'SUPER_ADMIN'] },
        },
      ],
      responses: {
        '200': {
          description: 'The paginated staff list.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/StaffListPage' },
            },
          },
        },
        '400': errorResponse('`INVALID_PAGINATION` or `INVALID_STAFF_ROLE`.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
      },
    },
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
  '/students': {
    get: {
      tags: ['Identity'],
      operationId: 'listStudents',
      summary: 'List student accounts',
      description:
        'Returns paginated student account details without password hashes. SUPER_ADMIN access is required.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: pageParameters,
      responses: {
        '200': {
          description: 'The paginated student list.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/StudentAccountListPage' },
            },
          },
        },
        '400': errorResponse('Pagination parameters are invalid.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
      },
    },
  },
  '/students/{matricule_number}': {
    get: {
      tags: ['Identity'],
      operationId: 'getStudent',
      summary: 'Get a student account',
      description:
        'Returns one student account without password hashes. SUPER_ADMIN access is required.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: [
        {
          name: 'matricule_number',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^LMUI-[0-9]{2}-[0-9]{4}$' },
        },
      ],
      responses: {
        '200': {
          description: 'The requested student account.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['student'],
                properties: {
                  student: { $ref: '#/components/schemas/StudentAdminSummary' },
                },
              },
            },
          },
        },
        '400': errorResponse('The student matricule is invalid.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse('The student account was not found.'),
      },
    },
    delete: {
      tags: ['Identity'],
      operationId: 'deleteStudent',
      summary: 'Delete a student account',
      description:
        'Permanently deletes the student account, biometric device bindings, authentication/enrollment challenges, and attendance records. Immutable audit events are preserved. SUPER_ADMIN access is required.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: [
        {
          name: 'matricule_number',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^LMUI-[0-9]{2}-[0-9]{4}$' },
        },
      ],
      responses: {
        '200': {
          description: 'The account and linked operational records were deleted.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/StudentAccountDeletionResponse' },
            },
          },
        },
        '400': errorResponse('The student matricule is invalid.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse('The student account was not found.'),
      },
    },
  },
  '/staff/{staff_id}/role': {
    patch: {
      ...plannedOperation(
        'Identity',
        'updateStaffRole',
        'Update a staff role',
        'SUPER_ADMIN',
        'staff_id',
      ),
      'x-contract-status': 'approved',
      description: 'Only SUPER_ADMIN may update staff roles; the change is audit logged.',
      parameters: [
        {
          name: 'staff_id',
          in: 'path',
          required: true,
          schema: { type: 'string', pattern: '^[1-9][0-9]*$' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/StaffRoleUpdateRequest' },
          },
        },
      },
      responses: {
        '200': {
          description: 'Staff role updated.',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/StaffRoleUpdateResponse' },
            },
          },
        },
        '400': errorResponse('The staff ID or requested role is invalid.'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse('The staff account was not found.'),
        '409': errorResponse('The role update conflicts with an account invariant.'),
        '501': errorResponse('Staff role updates are not implemented.'),
      },
    },
  },
};
