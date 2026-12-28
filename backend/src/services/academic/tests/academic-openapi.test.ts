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
  it('documents course CRUD with request and response schemas', async () => {
    const response = await request(app).get('/api/openapi.json');
    const { paths, components } = response.body;

    expect(paths['/courses'].post.requestBody.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/CourseCreateRequest',
    });
    expect(paths['/courses'].post.responses['201'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/CourseResponse',
    });
    expect(paths['/courses/{course_id}'].get).toMatchObject({
      operationId: 'getCourse',
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(paths['/courses/{course_id}'].patch).toMatchObject({
      operationId: 'updateCourse',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(paths['/courses/{course_id}'].patch.responses).toHaveProperty('409');
    expect(paths['/courses/{course_id}'].delete).toMatchObject({
      operationId: 'deleteCourse',
      'x-required-access': 'SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(paths['/courses/{course_id}'].delete.responses['409'].description).toContain(
      'COURSE_HAS_SESSIONS',
    );
    expect(paths['/courses/{course_id}/lecturers'].get.operationId).toBe('listCourseLecturers');
    expect(
      paths['/courses/{course_id}/lecturers/{staff_id}'].post.responses,
    ).toHaveProperty('200');

    expect(components.schemas.CourseCreateRequest).toMatchObject({
      required: ['course_name', 'course_code'],
      additionalProperties: false,
      properties: {
        course_name: { maxLength: 200 },
        course_code: { maxLength: 20 },
      },
    });
    expect(components.schemas.CourseUpdateRequest.minProperties).toBe(1);
    for (const name of [
      'Course',
      'CourseList',
      'CourseDetailResponse',
      'CourseLecturer',
      'CourseLecturerList',
      'CourseDeleteResponse',
      'LecturerAssignmentResponse',
    ]) {
      expect(components.schemas).toHaveProperty(name);
    }
  });

  it('resolves every schema reference in the academic paths', async () => {
    const response = await request(app).get('/api/openapi.json');
    const { paths, components } = response.body;
    const academic = Object.entries(paths).filter(([path]) =>
      /^\/(courses|departments)/.test(path),
    );
    const refs = JSON.stringify(academic).match(/#\/components\/schemas\/[A-Za-z]+/g) ?? [];

    expect(refs.length).toBeGreaterThan(0);
    for (const ref of new Set(refs)) {
      expect(components.schemas).toHaveProperty(ref.split('/').pop() as string);
    }
  });
});
