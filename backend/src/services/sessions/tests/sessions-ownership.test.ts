import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'sessions-test-secret-with-at-least-thirty-two-characters');
  vi.stubEnv('QR_SIGNING_KEY_ID', '');
  vi.stubEnv('QR_SIGNING_PRIVATE_KEY', '');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('session ownership and role requirements', () => {
  it('does not allow unauthenticated session creation', async () => {
    const response = await request(app).post('/api/sessions').send({});

    expect(response.status).toBe(401);
  });

  it('fails closed when QR signing keys are not configured', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '12', status: 'OPEN' }],
    } as never);
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('QR_SIGNING_UNAVAILABLE');
  });

  it('allows the session owner to close an open session', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '12', status: 'CLOSED', closed_at: '2026-03-01T10:00:00Z' }],
    } as never);
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .patch('/api/sessions/12/close')
      .set('authorization', `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.session.status).toBe('CLOSED');
  });

  it('does not expose another lecturer roster through the unimplemented endpoint', async () => {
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
