import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('attendance OpenAPI contract', () => {
  it('documents all attendance operations', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toHaveProperty('/attendance/challenges');
    expect(response.body.paths).toHaveProperty('/attendance/verify');
    expect(response.body.paths).toHaveProperty('/attendance/{id}/review');
    expect(response.body.paths).toHaveProperty('/attendance/manual-exception');
    expect(response.body.paths).toHaveProperty('/attendance/history');
  });

  it('marks attendance operations as planned', async () => {
    const response = await request(app).get('/api/openapi.json');

    for (const path of [
      '/attendance/challenges',
      '/attendance/verify',
      '/attendance/{id}/review',
      '/attendance/manual-exception',
      '/attendance/history',
    ]) {
      const operation =
        path === '/attendance/challenges'
          ? response.body.paths[path].post
          : path === '/attendance/verify'
            ? response.body.paths[path].post
            : path === '/attendance/{id}/review'
              ? response.body.paths[path].patch
              : path === '/attendance/history'
                ? response.body.paths[path].get
                : response.body.paths[path].post;

      expect(operation['x-implementation-status']).toBe('planned');
    }
  });

  it('defines role requirements for attendance operations', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/attendance/challenges'].post['x-required-access']).toBe('STUDENT');
    expect(response.body.paths['/attendance/verify'].post['x-required-access']).toBe('STUDENT');
    expect(response.body.paths['/attendance/{id}/review'].patch['x-required-access']).toBe('LECTURER');
    expect(response.body.paths['/attendance/manual-exception'].post['x-required-access']).toBe(
      'ADMIN_OR_SUPER_ADMIN',
    );
    expect(response.body.paths['/attendance/history'].get['x-required-access']).toBe('STUDENT');
  });

  it('includes the review record path parameter', async () => {
    const response = await request(app).get('/api/openapi.json');
    const operation = response.body.paths['/attendance/{id}/review'].patch;

    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'id', in: 'path', required: true }),
      ]),
    );
  });

  it('publishes the approved payload schemas without implying implementation', async () => {
    const response = await request(app).get('/api/openapi.json');
    const paths = response.body.paths;

    expect(paths['/attendance/challenges'].post.requestBody.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/AttendanceChallengeRequest',
    });
    expect(paths['/attendance/verify'].post.requestBody.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/AttendanceVerificationRequest',
    });
    expect(paths['/attendance/verify'].post.responses).toHaveProperty('501');
    expect(paths['/attendance/verify'].post['x-contract-status']).toBe('approved');
    expect(paths['/attendance/verify'].post.responses).not.toHaveProperty('422');
    expect(paths['/attendance/history'].get.responses['200'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/AttendanceHistoryPage',
    });
    expect(response.body.components.schemas).toHaveProperty('ApiError');
    expect(response.body.components.schemas.ManualAttendanceExceptionRequest).toMatchObject({
      required: ['matricule_number', 'session_id', 'reason'],
      properties: { reason: { minLength: 1 } },
    });
  });
});
