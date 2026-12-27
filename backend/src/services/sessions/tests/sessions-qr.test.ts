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
  it('requires lecturer authentication before issuing a QR token', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose a QR token or signing secret to an unauthenticated caller', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({ signing_secret: 'SERVER-SIGNING-SECRET' });

    expect(JSON.stringify(response.body)).not.toContain('SERVER-SIGNING-SECRET');
    expect(response.body).not.toHaveProperty('qr_token');
    expect(response.status).toBe(401);
  });

  it('does not accept unauthenticated QR verification attempts', async () => {
    const payload = { session_id: '12', qr_token_id: 'same-token' };
    const first = await request(app).post('/api/attendance/verify').send(payload);
    const second = await request(app).post('/api/attendance/verify').send(payload);

    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
    expect(queryMock).not.toHaveBeenCalled();
  });
});
