import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: {
    connect: vi.fn(),
    query: vi.fn(),
  },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';

const connectMock = vi.mocked(pool.connect);
const baselineJson = JSON.stringify({
  networks: [
    {
      ssid: 'Test Campus',
      bssids: ['02:11:22:33:44:55'],
      cidrs: ['192.0.2.0/24'],
    },
  ],
});
const sessionInput = {
  course_id: '5',
  room_lat: 4.15,
  room_lng: 9.25,
  geofence_radius_m: 40,
  wifi_subnet: '192.0.2.0/26',
};

let app: ReturnType<typeof createApp>;
let clientQuery: ReturnType<typeof vi.fn>;
let clientRelease: ReturnType<typeof vi.fn>;

function token(role: 'LECTURER' | 'ADMIN' | 'SUPER_ADMIN'): string {
  return createStaffAccessToken({ staff_id: '12', role }).token;
}

function queueRows(...rows: unknown[][]): void {
  for (const resultRows of rows) {
    clientQuery.mockResolvedValueOnce({ rows: resultRows } as never);
  }
}

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'a sufficiently long test-only JWT secret value');
  vi.stubEnv('CAMPUS_WIFI_BASELINE_JSON', baselineJson);
  vi.stubEnv('TRUSTED_PROXY_CIDRS', '');
  vi.stubEnv('TRUST_PROXY', 'false');
  clientQuery = vi.fn();
  clientRelease = vi.fn();
  connectMock.mockReset();
  connectMock.mockResolvedValue({
    query: clientQuery,
    release: clientRelease,
  } as never);
  app = createApp();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('POST /api/sessions', () => {
  it('allows only lecturer tokens to create a session', async () => {
    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('ADMIN')}`)
      .send(sessionInput);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(connectMock).not.toHaveBeenCalled();
  });

  it.each([
    ['latitude', { room_lat: 91 }],
    ['longitude', { room_lng: 181 }],
    ['lower geofence radius', { geofence_radius_m: 29 }],
    ['upper geofence radius', { geofence_radius_m: 51 }],
  ])('rejects an invalid %s before opening a transaction', async (_field, change) => {
    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send({ ...sessionInput, ...change });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_SESSION_INPUT');
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('creates a session only for an assigned active lecturer and approved subnet', async () => {
    queueRows(
      [],
      [{ staff_id: '12' }],
      [{ allowed: true }],
      [
        {
          id: '90',
          course_id: '5',
          staff_id: '12',
          room_lat: 4.15,
          room_lng: 9.25,
          geofence_radius_m: 40,
          wifi_subnet: '192.0.2.0/26',
          status: 'OPEN',
        },
      ],
      [],
    );

    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send(sessionInput);

    expect(response.status).toBe(201);
    expect(response.body.session).toEqual({
      id: '90',
      course_id: '5',
      staff_id: '12',
      room_lat: 4.15,
      room_lng: 9.25,
      geofence_radius_m: 40,
      wifi_subnet: '192.0.2.0/26',
      status: 'OPEN',
    });
    expect(clientQuery.mock.calls[0][0]).toBe('BEGIN');
    expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('COMMIT');
    expect(clientRelease).toHaveBeenCalledOnce();
    expect(JSON.stringify(response.body)).not.toContain('Test Campus');
  });

  it('rolls back rather than creating a session with an unapproved subnet', async () => {
    queueRows([], [{ staff_id: '12' }], [{ allowed: false }], []);

    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send(sessionInput);

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('WIFI_SUBNET_OUTSIDE_CAMPUS');
    expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(clientQuery.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO'))).toBe(
      false,
    );
  });

  it('rolls back when the lecturer is not assigned to the course', async () => {
    queueRows([], [], []);

    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send(sessionInput);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('COURSE_ASSIGNMENT_REQUIRED');
    expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
  });

  it('fails with 503 until the authorized campus baseline is configured', async () => {
    vi.stubEnv('CAMPUS_WIFI_BASELINE_JSON', '');
    app = createApp();

    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send(sessionInput);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('CAMPUS_BASELINE_NOT_CONFIGURED');
    expect(connectMock).not.toHaveBeenCalled();
  });
});
