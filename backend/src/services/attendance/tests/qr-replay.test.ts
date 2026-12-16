import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('rotating QR and replay protection requirements', () => {
  it('does not issue a QR token from the planned session route', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({});

    expect(response.status).toBe(501);
  });

  it('does not accept QR replay in verification', async () => {
    const replayPayload = { session_id: '12', qr_token_id: 'reused-qr-token' };
    const first = await request(app).post('/api/attendance/verify').send(replayPayload);
    const second = await request(app).post('/api/attendance/verify').send(replayPayload);

    expect(first.status).toBe(501);
    expect(second.status).toBe(501);
  });

  it('does not expose an issued QR token from a planned route', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({});

    expect(response.body).not.toHaveProperty('qr_token');
  });
});
