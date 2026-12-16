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

describe('device API routes', () => {
  it.each([
    ['post', '/api/biometric/devices/challenge'],
    ['post', '/api/biometric/devices'],
    ['delete', '/api/biometric/devices/12'],
  ] as const)('%s %s returns an explicit 501 response', async (method, path) => {
    const response =
      method === 'post'
        ? await request(app).post(path).send({})
        : await request(app).delete(path);

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not query PostgreSQL for planned device routes', async () => {
    await request(app).post('/api/biometric/devices/challenge').send({});
    await request(app).post('/api/biometric/devices').send({});
    await request(app).delete('/api/biometric/devices/12');

    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown device route', async () => {
    const response = await request(app).get('/api/biometric/devices');

    expect(response.status).toBe(404);
  });

  it('handles malformed JSON without exposing device-key details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('content-type', 'application/json')
      .send('{"public_key_pem":"private-detail"');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-detail');
  });
});
