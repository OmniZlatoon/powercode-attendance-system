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
  it('does not close a session in the planned state', async () => {
    const response = await request(app)
      .patch('/api/sessions/12/close')
      .send({});

    expect(response.status).toBe(501);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose closed_at or CLOSED status before implementation', async () => {
    const response = await request(app)
      .patch('/api/sessions/12/close')
      .send({});

    expect(response.body).not.toHaveProperty('closed_at');
    expect(response.body).not.toHaveProperty('status', 'CLOSED');
  });

  it('does not allow attendance roster access in the planned state', async () => {
    const response = await request(app).get('/api/sessions/12/attendance');

    expect(response.status).toBe(501);
  });
});
