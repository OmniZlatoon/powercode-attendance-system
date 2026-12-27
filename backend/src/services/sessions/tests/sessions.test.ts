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
const sessionInput = { course_id: '5', hall_id: '3' };
const hallRow = {
  hall_name: 'Hall A',
  latitude: '4.153412',
  longitude: '9.242318',
  geofence_radius_m: 13,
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
    ['a missing hall', { course_id: '5' }],
    ['an invalid hall ID', { course_id: '5', hall_id: '0' }],
    ['an invalid course ID', { course_id: 'abc', hall_id: '3' }],
    ['manual coordinates', { ...sessionInput, room_lat: 4.15 }],
    ['a manual radius', { ...sessionInput, geofence_radius_m: 50 }],
    ['a manual Wi-Fi subnet', { ...sessionInput, wifi_subnet: '192.0.2.0/24' }],
  ])('rejects %s before opening a transaction', async (_label, payload) => {
    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send(payload);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_SESSION_INPUT');
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('opens a session with the location and radius copied from the hall', async () => {
    queueRows(
      [],
      [{ staff_id: '12' }],
      [hallRow],
      [
        {
          id: '90',
          course_id: '5',
          staff_id: '12',
          room_lat: 4.153412,
          room_lng: 9.242318,
          geofence_radius_m: 13,
          wifi_subnet: null,
          hall_id: '3',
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
      room_lat: 4.153412,
      room_lng: 9.242318,
      geofence_radius_m: 13,
      wifi_subnet: null,
      hall_id: '3',
      hall_name: 'Hall A',
      status: 'OPEN',
    });
    const hallQuery = clientQuery.mock.calls[2];
    expect(hallQuery[0]).toContain('FROM campus.lecture_halls');
    expect(hallQuery[0]).toContain('is_active = TRUE');
    expect(hallQuery[0]).toContain('FOR SHARE');
    expect(hallQuery[1]).toEqual(['3']);
    const insert = clientQuery.mock.calls[3];
    expect(insert[0]).toContain('INSERT INTO sessions.attendance_sessions');
    expect(insert[1]).toEqual(['5', '12', '3', '4.153412', '9.242318', 13]);
    expect(clientQuery.mock.calls[0][0]).toBe('BEGIN');
    expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('COMMIT');
    expect(clientRelease).toHaveBeenCalledOnce();
  });

  it('rolls back when the hall does not exist or is inactive', async () => {
    queueRows([], [{ staff_id: '12' }], [], []);

    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${token('LECTURER')}`)
      .send(sessionInput);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('LECTURE_HALL_NOT_FOUND');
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
});
