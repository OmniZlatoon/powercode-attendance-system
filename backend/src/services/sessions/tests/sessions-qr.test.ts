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

describe('rotating session QR requirements', () => {
  it('does not issue a QR token in the planned state', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({});

    expect(response.status).toBe(501);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose a QR token or signing secret', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({ signing_secret: 'SERVER-SIGNING-SECRET' });

    expect(JSON.stringify(response.body)).not.toContain('SERVER-SIGNING-SECRET');
    expect(response.body).not.toHaveProperty('qr_token');
  });

  it('does not accept replayed QR verification as successful', async () => {
    const payload = { session_id: '12', qr_token_id: 'same-token' };
    const first = await request(app).post('/api/attendance/verify').send(payload);
    const second = await request(app).post('/api/attendance/verify').send(payload);

    expect(first.status).toBe(501);
    expect(second.status).toBe(501);
  });
});
