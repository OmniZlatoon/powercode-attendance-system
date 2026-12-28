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

describe('attendance API routes', () => {
  it('GET /api/attendance/history requires a student bearer token', async () => {
    const response = await request(app).get('/api/attendance/history');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it.each([
    ['post', '/api/attendance/challenges'],
    ['post', '/api/attendance/verify'],
  ] as const)('%s %s requires a student bearer token', async (_method, path) => {
    const response = await request(app).post(path).send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it.each([
    ['patch', '/api/attendance/123/review'],
    ['post', '/api/attendance/manual-exception'],
  ] as const)('%s %s returns an explicit 501 response', async (method, path) => {
    const response =
      method === 'post'
        ? await request(app).post(path).send({})
        : method === 'patch'
          ? await request(app).patch(path).send({})
          : await request(app).get(path);

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not query PostgreSQL for planned or unauthenticated attendance routes', async () => {
    await request(app).post('/api/attendance/challenges').send({});
    await request(app).post('/api/attendance/verify').send({});
    await request(app).patch('/api/attendance/123/review').send({});
    await request(app).post('/api/attendance/manual-exception').send({});
    await request(app).get('/api/attendance/history');

    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown attendance route', async () => {
    const response = await request(app).get('/api/attendance/unknown');

    expect(response.status).toBe(404);
  });

  it('handles malformed JSON without exposing request contents', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/attendance/verify')
      .set('content-type', 'application/json')
      .send('{"signature":"private-value"');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-value');
  });
});
