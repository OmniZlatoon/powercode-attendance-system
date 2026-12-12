import { plannedOperation } from '../../openapi/operation';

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
    post: plannedOperation('Academic', 'createDepartment', 'Create a department', 'SUPER_ADMIN'),
  },
  '/courses': {
    get: plannedOperation('Academic', 'listCourses', 'List courses', 'STAFF_OR_STUDENT'),
    post: plannedOperation('Academic', 'createCourse', 'Create a course', 'SUPER_ADMIN'),
  },
};
