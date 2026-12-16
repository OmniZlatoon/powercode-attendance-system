import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'sessions-test-secret-with-at-least-thirty-two-characters');
});

describe('session ownership and role requirements', () => {
  it('does not allow unauthenticated session creation', async () => {
    const response = await request(app).post('/api/sessions').send({});

    expect(response.status).toBe(401);
  });

  it('does not implement lecturer QR generation yet', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(501);
  });

  it('does not implement lecturer session closure yet', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .patch('/api/sessions/12/close')
      .set('authorization', `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(501);
  });

  it('does not implement another lecturer roster access yet', async () => {
    const token = createStaffAccessToken({
      staff_id: '21',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .get('/api/sessions/12/attendance')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(501);
  });
});
