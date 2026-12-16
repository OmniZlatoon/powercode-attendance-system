import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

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

  it('does not accept a forged lecturer owner in planned session creation', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ staff_id: '1', course_id: '400' });

    expect(response.status).toBe(501);
  });
});
