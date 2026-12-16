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

describe('identity routes', () => {
  it.each([
    ['post', '/api/auth/student/register'],
    ['post', '/api/auth/student/login'],
  ] as const)('%s %s rejects an empty request', async (method, path) => {
    const response =
      method === 'post'
        ? await request(app).post(path).send({})
        : await request(app).get(path);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
  });

  it('requires authentication before listing staff', async () => {
    const response = await request(app).get('/api/staff');

    expect(response.status).toBe(401);
  });

  it('requires authentication before updating staff roles', async () => {
    const response = await request(app)
      .patch('/api/staff/42/role')
      .send({ role: 'ADMIN' });

    expect(response.status).toBe(401);
  });

  it('does not query PostgreSQL for invalid student requests', async () => {
    await request(app).post('/api/auth/student/register').send({});
    await request(app).post('/api/auth/student/login').send({});

    expect(queryMock).not.toHaveBeenCalled();
  });

  it('handles malformed JSON on identity routes safely', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/auth/login')
      .set('content-type', 'application/json')
      .send('{"email":"staff@example.edu"');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(log.mock.calls)).not.toContain('staff@example.edu');
  });
});
