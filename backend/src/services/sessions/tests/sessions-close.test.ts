import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('session closure requirements', () => {
  it('requires lecturer authentication before session closure', async () => {
    const response = await request(app)
      .patch('/api/sessions/12/close')
      .send({});

    expect(response.status).toBe(401);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose closure state to an unauthenticated caller', async () => {
    const response = await request(app)
      .patch('/api/sessions/12/close')
      .send({});

    expect(response.body).not.toHaveProperty('closed_at');
    expect(response.body).not.toHaveProperty('status', 'CLOSED');
  });

  it('keeps the not-yet-implemented attendance roster endpoint explicit', async () => {
    const response = await request(app).get('/api/sessions/12/attendance');

    expect(response.status).toBe(501);
  });
});
