import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('session geofence requirements', () => {
  it('does not accept latitude outside valid range in the planned state', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ room_lat: 91, room_lng: 9.231 });

    expect(response.status).toBe(501);
  });

  it('does not accept longitude outside valid range in the planned state', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ room_lat: 4.156, room_lng: 181 });

    expect(response.status).toBe(501);
  });

  it('does not accept geofence radius below 30 metres', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ geofence_radius_m: 29 });

    expect(response.status).toBe(501);
  });

  it('does not accept geofence radius above 50 metres', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ geofence_radius_m: 51 });

    expect(response.status).toBe(501);
  });

  it('does not expose classroom coordinates in malformed responses', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({ room_lat: 4.156, room_lng: 9.231 });

    expect(JSON.stringify(response.body)).not.toContain('4.156');
    expect(JSON.stringify(response.body)).not.toContain('9.231');
  });
});
