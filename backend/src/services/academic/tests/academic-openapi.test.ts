import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('academic OpenAPI contract', () => {
  it('documents department listing as implemented and public', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/departments'].get).toMatchObject({
      operationId: 'listDepartments',
      tags: ['Academic'],
      security: [],
      'x-required-access': 'PUBLIC',
      responses: {
        '200': expect.any(Object),
        '500': expect.any(Object),
      },
    });
  });

  it('documents department creation as an implemented admin operation', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/departments'].post).toMatchObject({
      operationId: 'createDepartment',
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
  });

  it('documents course operations with their required access levels', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/courses'].get).toMatchObject({
      operationId: 'listCourses',
      'x-required-access': 'STAFF_OR_STUDENT',
      'x-implementation-status': 'implemented',
    });
    expect(response.body.paths['/courses'].post).toMatchObject({
      operationId: 'createCourse',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
  });

  it('documents lecturer-course assignment and removal routes', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    const path = response.body.paths['/courses/{course_id}/lecturers/{staff_id}'];
    expect(path.post).toMatchObject({
      operationId: 'assignLecturerToCourse',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(path.delete).toMatchObject({
      operationId: 'removeLecturerFromCourse',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
  });
});
