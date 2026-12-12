import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';

const app = createApp();
const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  queryMock.mockReset();
});

describe('session creation requirements', () => {
  it('does not create a session in the planned state', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({
        course_id: '400',
        room_lat: 4.156,
        room_lng: 9.231,
        geofence_radius_m: 40,
        wifi_subnet: '10.20.0.0/16',
      });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not simulate an open session or owner ID', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .send({
        course_id: '400',
        staff_id: '20',
        status: 'OPEN',
      });

    expect(response.body).not.toHaveProperty('session');
    expect(response.body).not.toHaveProperty('status', 'OPEN');
  });

  it('does not query the database before implementation', async () => {
    await request(app).post('/api/sessions').send({
      course_id: '400',
      geofence_radius_m: 40,
    });

    expect(queryMock).not.toHaveBeenCalled();
  });
});
