import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('session Wi-Fi requirements', () => {
  it('does not accept a campus Wi-Fi configuration in the planned state', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ wifi_subnet: '10.20.0.0/16' });

    expect(response.status).toBe(501);
  });

  it('does not accept invalid CIDR input as successful', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ wifi_subnet: 'not-a-cidr' });

    expect(response.status).not.toBe(200);
  });

  it('does not report success for mobile-data synchronization', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({
        sync_mode: 'OFFLINE_CAMPUS_SYNC',
        wifi_subnet: '10.20.0.0/16',
        campus_wifi: false,
      });

    expect(response.body).not.toHaveProperty('status', 'PRESENT');
  });
});
