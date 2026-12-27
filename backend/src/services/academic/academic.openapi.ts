const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ApiError' },
    },
  },
});

const jsonResponse = (description: string, schema: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: `#/components/schemas/${schema}` },
    },
  },
});

const courseIdParameter = {
  name: 'course_id',
  in: 'path',
  required: true,
  description: 'The course ID returned by `GET /courses` or `POST /courses`.',
  schema: { type: 'string', pattern: '^[1-9][0-9]*$', example: '1' },
};

const staffIdParameter = {
  name: 'staff_id',
  in: 'path',
  required: true,
  description: 'The lecturer staff ID. Find it with `GET /staff?role=LECTURER`.',
  schema: { type: 'string', pattern: '^[1-9][0-9]*$', example: '2' },
};

export const academicOpenApiSchemas = {
  Course: {
    type: 'object',
    additionalProperties: false,
    required: ['course_id', 'course_name', 'course_code'],
    properties: {
      course_id: { type: 'string', pattern: '^[1-9][0-9]*$', example: '1' },
      course_name: { type: 'string', example: 'Software Construction' },
      course_code: { type: 'string', example: 'SWE301' },
    },
  },
  CourseCreateRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['course_name', 'course_code'],
    properties: {
      course_name: {
        type: 'string',
        minLength: 1,
        maxLength: 200,
        description: 'Trimmed before saving.',
        example: 'Software Construction',
      },
      course_code: {
        type: 'string',
        minLength: 1,
        maxLength: 20,
        description: 'Trimmed and upper-cased. Unique without regard to case.',
        example: 'SWE301',
      },
    },
  },
  CourseUpdateRequest: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    description: 'Send at least one field. Omitted fields keep their current value.',
    properties: {
      course_name: { type: 'string', minLength: 1, maxLength: 200, example: 'Software Construction II' },
      course_code: { type: 'string', minLength: 1, maxLength: 20, example: 'SWE302' },
    },
  },
  CourseResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['course'],
    properties: { course: { $ref: '#/components/schemas/Course' } },
  },
  CourseList: {
    type: 'object',
    additionalProperties: false,
    required: ['data'],
    properties: {
      data: { type: 'array', items: { $ref: '#/components/schemas/Course' } },
    },
  },
  CourseLecturer: {
    type: 'object',
    additionalProperties: false,
    required: ['staff_id', 'staff_name', 'email', 'is_active', 'assigned_at'],
    properties: {
      staff_id: { type: 'string', pattern: '^[1-9][0-9]*$', example: '2' },
      staff_name: { type: 'string', example: 'Dr. Example Lecturer' },
      email: { type: 'string', format: 'email', example: 'lecturer@example.edu' },
      is_active: { type: 'boolean' },
      assigned_at: { type: 'string', format: 'date-time' },
    },
  },
  CourseDetailResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['course'],
    properties: {
      course: {
        allOf: [
          { $ref: '#/components/schemas/Course' },
          {
            type: 'object',
            required: ['lecturers'],
            properties: {
              lecturers: {
                type: 'array',
                items: { $ref: '#/components/schemas/CourseLecturer' },
              },
            },
          },
        ],
      },
    },
  },
  CourseLecturerList: {
    type: 'object',
    additionalProperties: false,
    required: ['course_id', 'lecturers'],
    properties: {
      course_id: { type: 'string', pattern: '^[1-9][0-9]*$' },
      lecturers: {
        type: 'array',
        items: { $ref: '#/components/schemas/CourseLecturer' },
      },
    },
  },
  CourseDeleteResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['course', 'removed_assignments'],
    properties: {
      course: { $ref: '#/components/schemas/Course' },
      removed_assignments: {
        type: 'integer',
        minimum: 0,
        description: 'Lecturer assignments removed with the course.',
      },
    },
  },
  LecturerAssignmentResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['assignment'],
    properties: {
      assignment: {
        type: 'object',
        additionalProperties: false,
        required: ['staff_id', 'course_id'],
        properties: {
          staff_id: { type: 'string', pattern: '^[1-9][0-9]*$' },
          course_id: { type: 'string', pattern: '^[1-9][0-9]*$' },
        },
      },
    },
  },
};

export const academicOpenApiPaths = {
  '/departments': {
    get: {
      tags: ['Academic'],
      operationId: 'listDepartments',
      summary: 'List departments',
      security: [],
      'x-required-access': 'PUBLIC',
      responses: {
        '200': { description: 'Departments returned.' },
        '500': { description: 'The department list could not be retrieved.' },
      },
    },
    post: {
      tags: ['Academic'],
      operationId: 'createDepartment',
      summary: 'Create a department',
      description:
        'Creates and audits a department. Names are unique without regard to letter case.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['dept_name'],
              properties: {
                dept_name: {
                  type: 'string',
                  minLength: 1,
                  maxLength: 150,
                  example: 'Software Engineering',
                },
              },
            },
          },
        },
      },
      responses: {
        '201': {
          description: 'Department created.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['data'],
                properties: {
                  data: {
                    type: 'object',
                    required: ['dept_id', 'dept_name'],
                    properties: {
                      dept_id: { type: 'string' },
                      dept_name: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
        '400': { description: 'The department name is invalid.' },
        '401': { description: 'A valid staff bearer token is required.' },
        '403': { description: 'The staff role is not permitted.' },
        '409': { description: 'A department with this name already exists.' },
        '500': { description: 'The department could not be created.' },
      },
    },
  },
  '/courses': {
    get: {
      tags: ['Academic'],
      operationId: 'listCourses',
      summary: 'List courses',
      description: 'Returns every course, ordered by course code.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STAFF_OR_STUDENT',
      'x-implementation-status': 'implemented',
      responses: {
        '200': jsonResponse('Courses returned.', 'CourseList'),
        '401': errorResponse('Authentication is required.'),
      },
    },
    post: {
      tags: ['Academic'],
      operationId: 'createCourse',
      summary: 'Create a course',
      description:
        'Creates and audits a course (`COURSE_CREATE`). Step 1 of preparing a course for attendance: then assign a lecturer with `POST /courses/{course_id}/lecturers/{staff_id}`.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/CourseCreateRequest' },
          },
        },
      },
      responses: {
        '201': jsonResponse('Course created.', 'CourseResponse'),
        '400': errorResponse('`INVALID_REQUEST`: a field is missing, empty, too long, or unknown.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '409': errorResponse('`COURSE_CODE_ALREADY_EXISTS`.'),
      },
    },
  },
  '/courses/{course_id}': {
    get: {
      tags: ['Academic'],
      operationId: 'getCourse',
      summary: 'Get a course and its assigned lecturers',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: [courseIdParameter],
      responses: {
        '200': jsonResponse('Course returned with its lecturers.', 'CourseDetailResponse'),
        '400': errorResponse('`INVALID_COURSE_ID`.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('ADMIN or SUPER_ADMIN access is required.'),
        '404': errorResponse('`COURSE_NOT_FOUND`.'),
      },
    },
    patch: {
      tags: ['Academic'],
      operationId: 'updateCourse',
      summary: 'Update a course name or code',
      description:
        'Changes `course_name` and/or `course_code`. Audited as `COURSE_UPDATE`. Existing sessions and attendance keep referring to the same course ID.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: [courseIdParameter],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/CourseUpdateRequest' },
          },
        },
      },
      responses: {
        '200': jsonResponse('Course updated.', 'CourseResponse'),
        '400': errorResponse('`INVALID_COURSE_ID` or `INVALID_REQUEST`.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse('`COURSE_NOT_FOUND`.'),
        '409': errorResponse('`COURSE_CODE_ALREADY_EXISTS`.'),
      },
    },
    delete: {
      tags: ['Academic'],
      operationId: 'deleteCourse',
      summary: 'Delete a course',
      description:
        'Deletes the course and its lecturer assignments in one transaction. Audited as `COURSE_DELETE`. A course that has any attendance session is refused, so attendance records stay attributable.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: [courseIdParameter],
      responses: {
        '200': jsonResponse('Course deleted.', 'CourseDeleteResponse'),
        '400': errorResponse('`INVALID_COURSE_ID`.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse('`COURSE_NOT_FOUND`.'),
        '409': errorResponse('`COURSE_HAS_SESSIONS`.'),
      },
    },
  },
  '/courses/{course_id}/lecturers': {
    get: {
      tags: ['Academic'],
      operationId: 'listCourseLecturers',
      summary: 'List the lecturers assigned to a course',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      parameters: [courseIdParameter],
      responses: {
        '200': jsonResponse('Assigned lecturers returned.', 'CourseLecturerList'),
        '400': errorResponse('`INVALID_COURSE_ID`.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('ADMIN or SUPER_ADMIN access is required.'),
        '404': errorResponse('`COURSE_NOT_FOUND`.'),
      },
    },
  },
  '/courses/{course_id}/lecturers/{staff_id}': {
    post: {
      tags: ['Academic'],
      operationId: 'assignLecturerToCourse',
      summary: 'Assign an active lecturer to a course',
      description:
        'The staff member must be an active `LECTURER`. Once assigned, that lecturer can open sessions for the course with `POST /sessions`. Audited as `LECTURER_COURSE_ASSIGN`. Repeating the request for an existing assignment returns `200` and changes nothing.',
      parameters: [courseIdParameter, staffIdParameter],
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '200': jsonResponse('The lecturer was already assigned.', 'LecturerAssignmentResponse'),
        '201': jsonResponse('Lecturer-course assignment created.', 'LecturerAssignmentResponse'),
        '400': errorResponse('`INVALID_REQUEST`: invalid lecturer or course ID.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse(
          '`LECTURER_OR_COURSE_NOT_FOUND`: the course does not exist, or the staff member does not exist or is not an active lecturer.',
        ),
      },
    },
    delete: {
      tags: ['Academic'],
      operationId: 'removeLecturerFromCourse',
      summary: 'Remove a lecturer-course assignment',
      description:
        'The lecturer can no longer open new sessions for the course. Existing sessions are unaffected. Audited as `LECTURER_COURSE_REMOVE`.',
      parameters: [courseIdParameter, staffIdParameter],
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '200': jsonResponse('Lecturer-course assignment removed.', 'LecturerAssignmentResponse'),
        '400': errorResponse('`INVALID_REQUEST`: invalid lecturer or course ID.'),
        '401': errorResponse('Authentication is required.'),
        '403': errorResponse('SUPER_ADMIN access is required.'),
        '404': errorResponse('`ASSIGNMENT_NOT_FOUND`.'),
      },
    },
  },
};
