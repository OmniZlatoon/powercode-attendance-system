import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';

const app = createApp();
const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  queryMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('session API routes', () => {
  it.each([
    ['post', '/api/sessions', 401, 'AUTHENTICATION_REQUIRED'],
    ['post', '/api/sessions/12/qr-token', 401, 'AUTHENTICATION_REQUIRED'],
    ['patch', '/api/sessions/12/close', 401, 'AUTHENTICATION_REQUIRED'],
    ['get', '/api/sessions/12/attendance', 501, 'NOT_IMPLEMENTED'],
  ] as const)(
    '%s %s returns its expected status and error code',
    async (method, path, expectedStatus, expectedError) => {
      let response;
      if (method === 'post') {
        response = await request(app).post(path).send({});
      } else if (method === 'patch') {
        response = await request(app).patch(path).send({});
      } else {
        response = await request(app).get(path);
      }

      expect(response.status).toBe(expectedStatus);
      expect(response.body.error.code).toBe(expectedError);
    },
  );

  it('does not query PostgreSQL for unauthenticated or unimplemented routes', async () => {
    await request(app).post('/api/sessions').send({});
    await request(app).post('/api/sessions/12/qr-token').send({});
    await request(app).patch('/api/sessions/12/close').send({});
    await request(app).get('/api/sessions/12/attendance');

    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown session route', async () => {
    const response = await request(app).get('/api/sessions/unknown');

    expect(response.status).toBe(404);
  });

  it('handles malformed JSON without exposing session details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/sessions')
      .set('content-type', 'application/json')
      .send('{"course_id":12');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(log.mock.calls)).not.toContain('course_id');
  });
});
