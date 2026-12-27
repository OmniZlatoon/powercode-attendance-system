import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();

describe('attendance security requirements', () => {
  it('does not accept unauthenticated verification attempts', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({ challenge_id: '44', qr_token_id: 'qr-1' });

    expect(response.status).toBe(401);
  });

  it('does not permit staff to use student attendance verification', async () => {
    vi.stubEnv('JWT_SECRET', 'attendance-security-secret-with-thirty-two-bytes');
    const response = await request(app)
      .post('/api/attendance/verify')
      .set(
        'authorization',
        `Bearer ${createStaffAccessToken({ staff_id: '7', role: 'ADMIN' }).token}`,
      )
      .send({ session_id: '12' });
    vi.unstubAllEnvs();

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('STUDENT_ACCESS_REQUIRED');
  });

  it('does not echo private key material in an error response', async () => {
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
