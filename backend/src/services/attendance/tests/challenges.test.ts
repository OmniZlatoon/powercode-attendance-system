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

describe('attendance challenge requirements', () => {
  it('treats challenge issuance as planned rather than successful', async () => {
    const response = await request(app)
      .post('/api/attendance/challenges')
      .set('authorization', 'Bearer student-token')
      .send({
        session_id: '12',
        device_id: '4',
      });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not accept challenge issuance without authentication metadata', async () => {
    const response = await request(app)
      .post('/api/attendance/challenges')
      .send({ session_id: '12', device_id: '4' });

    expect(response.status).toBe(501);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose challenge data for a planned implementation', async () => {
    const response = await request(app)
      .post('/api/attendance/challenges')
      .send({ session_id: '12' });

    expect(response.body).not.toHaveProperty('nonce_bytes');
    expect(response.body).not.toHaveProperty('challenge');
  });
});
