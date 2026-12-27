import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('GPS and Wi-Fi attendance evidence requirements', () => {
  it('does not report success for GPS evidence outside a geofence', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({
        gps: { latitude: 0, longitude: 0 },
        gps_verified: false,
      });

    expect(response.body).not.toHaveProperty('status', 'PRESENT');
  });

  it('does not report success for unauthorized Wi-Fi evidence', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({
        wifi_verified: false,
        wifi_subnet: '192.0.2.0/24',
      });

    expect(response.status).not.toBe(200);
  });

  it('does not let a client supply its own geofence radius', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({ geofence_radius_m: 10 });

    expect(response.status).toBe(401);
    expect(response.body).not.toHaveProperty('attendance');
  });

  it('does not accept missing location evidence as a successful result', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({ gps_verified: null, wifi_verified: null });

    expect(response.body).not.toHaveProperty('status', 'PRESENT');
  });
});
