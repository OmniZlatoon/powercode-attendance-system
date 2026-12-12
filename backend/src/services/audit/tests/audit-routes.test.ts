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

describe('audit API routes', () => {
  it('returns an explicit 501 response for audit listing', async () => {
    const response = await request(app).get('/api/audit');

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not query PostgreSQL for a planned audit route', async () => {
    await request(app).get('/api/audit');

    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown audit route', async () => {
    const response = await request(app).get('/api/audit/unknown');

    expect(response.status).toBe(404);
  });

  it('handles malformed query input safely', async () => {
    const response = await request(app).get('/api/audit').query({
      actor_id: 'unknown',
      page: 'not-a-number',
    });

    expect(response.status).toBe(501);
  });
});
