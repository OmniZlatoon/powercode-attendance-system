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
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STAFF_OR_STUDENT',
      'x-implementation-status': 'implemented',
      responses: {
        '200': { description: 'Courses returned.' },
        '401': { description: 'Authentication is required.' },
      },
    },
    post: {
      tags: ['Academic'],
      operationId: 'createCourse',
      summary: 'Create a course',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '201': { description: 'Course created.' },
        '400': { description: 'Invalid course request.' },
        '401': { description: 'Authentication is required.' },
        '403': { description: 'SUPER_ADMIN access is required.' },
        '409': { description: 'Course code already exists.' },
      },
    },
  },
  '/courses/{course_id}/lecturers/{staff_id}': {
    post: {
      tags: ['Academic'],
      operationId: 'assignLecturerToCourse',
      summary: 'Assign an active lecturer to a course',
      parameters: [
        { name: 'course_id', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'staff_id', in: 'path', required: true, schema: { type: 'string' } },
      ],
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '201': { description: 'Lecturer-course assignment created.' },
        '400': { description: 'Invalid lecturer or course ID.' },
        '401': { description: 'Authentication is required.' },
        '403': { description: 'SUPER_ADMIN access is required.' },
        '404': { description: 'Lecturer or course was not found.' },
      },
    },
    delete: {
      tags: ['Academic'],
      operationId: 'removeLecturerFromCourse',
      summary: 'Remove a lecturer-course assignment',
      parameters: [
        { name: 'course_id', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'staff_id', in: 'path', required: true, schema: { type: 'string' } },
      ],
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '200': { description: 'Lecturer-course assignment removed.' },
        '400': { description: 'Invalid lecturer or course ID.' },
        '401': { description: 'Authentication is required.' },
        '403': { description: 'SUPER_ADMIN access is required.' },
        '404': { description: 'Assignment was not found.' },
      },
    },
  },
};
