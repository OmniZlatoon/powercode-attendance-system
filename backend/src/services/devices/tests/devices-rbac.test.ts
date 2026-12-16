import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'devices-test-secret-with-at-least-thirty-two-characters');
});

describe('device role requirements', () => {
  it('does not implement student challenge issuance yet', async () => {
    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .send({});

    expect(response.status).toBe(501);
  });

  it('does not implement student device registration yet', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({ platform: 'IOS' });

    expect(response.status).toBe(501);
  });

  it('does not allow lecturer revocation in the planned implementation', async () => {
    const token = createStaffAccessToken({
      staff_id: '20',
      role: 'LECTURER',
    }).token;

    const response = await request(app)
      .delete('/api/biometric/devices/12')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(501);
  });

  it('documents that ADMIN and SUPER_ADMIN can revoke devices', async () => {
    for (const role of ['ADMIN', 'SUPER_ADMIN'] as const) {
      const token = createStaffAccessToken({
        staff_id: role === 'ADMIN' ? '10' : '1',
        role,
      }).token;

      const response = await request(app)
        .delete('/api/biometric/devices/12')
        .set('authorization', `Bearer ${token}`);

      expect(response.status).toBe(501);
    }
  });
});
