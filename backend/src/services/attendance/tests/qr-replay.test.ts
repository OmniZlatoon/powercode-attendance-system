import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('rotating QR and replay protection requirements', () => {
  it('requires lecturer authentication before QR token issuance', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('does not accept unauthenticated QR replay attempts', async () => {
    const replayPayload = { session_id: '12', qr_token_id: 'reused-qr-token' };
    const first = await request(app).post('/api/attendance/verify').send(replayPayload);
    const second = await request(app).post('/api/attendance/verify').send(replayPayload);

    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
  });

  it('does not expose a QR token to an unauthenticated caller', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({});

    expect(response.status).toBe(401);
    expect(response.body).not.toHaveProperty('qr_token');
  });
});
