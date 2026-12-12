import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'audit-test-secret-with-at-least-thirty-two-characters');
});

describe('audit route role requirements', () => {
  it('requires authentication before audit access', async () => {
    const response = await request(app).get('/api/audit');

    expect(response.status).toBe(501);
  });

  it('does not implement successful audit access for ADMIN', async () => {
    const token = createStaffAccessToken({
      staff_id: '10',
      role: 'ADMIN',
    }).token;

    const response = await request(app)
      .get('/api/audit')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(501);
  });

  it('does not implement successful audit access for SUPER_ADMIN', async () => {
    const token = createStaffAccessToken({
      staff_id: '1',
      role: 'SUPER_ADMIN',
    }).token;

    const response = await request(app)
      .get('/api/audit')
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(501);
  });
});
