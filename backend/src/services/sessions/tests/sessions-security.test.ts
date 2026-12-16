import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'sessions-test-secret-with-at-least-thirty-two-characters');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('session security requirements', () => {
  it('does not expose SQL injection input in session responses', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ course_id: "12'; DROP TABLE sessions.attendance_sessions; --" });

    expect(JSON.stringify(response.body)).not.toContain('DROP TABLE');
  });

  it('does not expose cross-session replay payloads', async () => {
    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .send({ session_id: '999', qr_token_id: 'reused-token' });

    expect(JSON.stringify(response.body)).not.toContain('reused-token');
  });

  it('does not accept oversized session identifiers as successful', async () => {
    const response = await request(app).get(
      `/api/sessions/${'9'.repeat(500)}/attendance`,
    );

    expect(response.status).not.toBe(200);
  });

  it('rejects a client-supplied lecturer owner', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;
    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token}`)
      .send({
        course_id: '400',
        staff_id: '1',
        room_lat: 4.156,
        room_lng: 9.231,
        geofence_radius_m: 40,
        wifi_subnet: '10.20.0.0/16',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_SESSION_INPUT');
  });
});
