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
        '503': { description: 'Database unavailable.' },
      },
    },
    post: {
      tags: ['Academic'],
      operationId: 'createDepartment',
      summary: 'Create a department',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
      responses: {
        '201': { description: 'Department created.' },
        '400': { description: 'Invalid department request.' },
        '401': { description: 'Authentication is required.' },
        '403': { description: 'SUPER_ADMIN access is required.' },
        '409': { description: 'Department already exists.' },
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
