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

describe('attendance verification requirements', () => {
  it('does not accept an attendance submission in the planned state', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({
        session_id: '12',
        challenge_id: '44',
        qr_token: 'signed-token',
        signature: 'base64-signature',
        gps: { latitude: 4.156, longitude: 9.231 },
        wifi_verified: true,
      });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose a verified PRESENT result before implementation', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({ session_id: '12', signature: 'valid-looking-signature' });

    expect(response.body).not.toHaveProperty('status', 'PRESENT');
  });

  it('does not treat incomplete signatures as successful', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({ session_id: '12' });

    expect(response.status).not.toBe(200);
    expect(response.status).not.toBe(201);
  });
});
