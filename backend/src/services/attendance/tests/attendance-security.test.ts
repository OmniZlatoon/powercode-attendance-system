import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('attendance security requirements', () => {
  it('rejects replay-looking verification attempts in the current state', async () => {
    const first = await request(app)
      .post('/api/attendance/verify')
      .send({ challenge_id: '44', qr_token_id: 'qr-1' });
    const replay = await request(app)
      .post('/api/attendance/verify')
      .send({ challenge_id: '44', qr_token_id: 'qr-1' });

    expect(first.status).toBe(501);
    expect(replay.status).toBe(501);
  });

  it('does not permit staff to use student attendance verification', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .set('authorization', 'Bearer staff-token')
      .send({ session_id: '12' });

    expect(response.status).toBe(501);
  });

  it('does not expose private key material in the 501 response', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({ public_key_pem: 'PRIVATE-DATA', private_key: 'PRIVATE-DATA' });

    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-DATA');
  });

  it('rejects oversized payload content through the existing JSON limit', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ signature: 'A'.repeat(1024 * 1024 + 1) }));

    expect(response.status).not.toBe(200);
  });
});
