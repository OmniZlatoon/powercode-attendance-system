import { generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  app,
  connectMock,
  hasQueryContaining,
  queueQueryRows,
  resetDatabaseMocks,
  staffToken,
} from './backendTestSupport';

const campusBaseline = JSON.stringify({
  networks: [{
    ssid: 'Test Campus',
    bssids: ['02:11:22:33:44:55'],
    cidrs: ['192.0.2.0/24'],
  }],
});

const sessionInput = {
  course_id: '5',
  room_lat: 4.15,
  room_lng: 9.25,
  geofence_radius_m: 40,
  wifi_subnet: '192.0.2.0/26',
};

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'lecturer-session-contract-secret-at-least-32-bytes');
  vi.stubEnv('CAMPUS_WIFI_BASELINE_JSON', campusBaseline);
  vi.stubEnv('TRUSTED_PROXY_CIDRS', '');
  vi.stubEnv('TRUST_PROXY', 'false');
  vi.stubEnv('QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON', '[]');
  resetDatabaseMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('lecturer session contracts', () => {
  it('opens a course-bound session with valid lecturer, geofence, and campus network', async () => {
    const clientQuery = vi.fn();
    const release = vi.fn();
    clientQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ staff_id: '20' }] })
      .mockResolvedValueOnce({ rows: [{ allowed: true }] })
      .mockResolvedValueOnce({
        rows: [{
          id: '90',
          course_id: '5',
          staff_id: '20',
          room_lat: 4.15,
          room_lng: 9.25,
          geofence_radius_m: 40,
          wifi_subnet: '192.0.2.0/26',
          status: 'OPEN',
        }],
      })
      .mockResolvedValueOnce({ rows: [] });
    connectMock.mockResolvedValueOnce({ query: clientQuery, release } as never);

    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send(sessionInput);

    expect(response.status).toBe(201);
    expect(response.body.session).toMatchObject({
      course_id: '5',
      staff_id: '20',
      room_lat: 4.15,
      room_lng: 9.25,
      geofence_radius_m: 40,
      wifi_subnet: '192.0.2.0/26',
      status: 'OPEN',
    });
    expect(clientQuery.mock.calls[0][0]).toBe('BEGIN');
    expect(clientQuery.mock.calls.at(-1)?.[0]).toBe('COMMIT');
    expect(release).toHaveBeenCalledOnce();
  });

  it.each([29, 51])('rejects a geofence radius outside the 30–50m range: %s', async (radius) => {
    const response = await request(app)
      .post('/api/sessions')
      .set('authorization', `Bearer ${staffToken('LECTURER')}`)
      .send({ ...sessionInput, geofence_radius_m: radius });

    expect(response.status).toBe(400);
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('prevents Lecturer A from closing or issuing a QR token for Lecturer B session', async () => {
    queueQueryRows([], [], []);

    const closeResponse = await request(app)
      .patch('/api/sessions/90/close')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send({});
    const qrResponse = await request(app)
      .post('/api/sessions/90/qr-token')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send({});

    expect(closeResponse.status).toBe(403);
    expect(qrResponse.status).toBe(403);
  });

  it('issues a signed, short-lived QR token anchored to server time', async () => {
    const keyPair = generateKeyPairSync('ed25519');
    vi.stubEnv('QR_SIGNING_KEY_ID', 'current-key');
    vi.stubEnv(
      'QR_SIGNING_PRIVATE_KEY',
      keyPair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    );
    queueQueryRows([{ id: '90', status: 'OPEN' }]);
    const before = Date.now();

    const response = await request(app)
      .post('/api/sessions/90/qr-token')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send({});

    const issued = Date.now();
    expect(response.status).toBe(200);
    expect(response.body.qr_token.expires_in).toBeGreaterThanOrEqual(15);
    expect(response.body.qr_token.expires_in).toBeLessThanOrEqual(30);
    expect(response.body.qr_token.token.split('.')).toHaveLength(3);
    const tokenPayloadText = Buffer.from(
      response.body.qr_token.token.split('.')[1] ?? '',
      'base64url',
    ).toString('utf8');
    const tokenPayload: unknown = JSON.parse(tokenPayloadText);
    expect(typeof tokenPayload).toBe('object');
    if (typeof tokenPayload === 'object' && tokenPayload !== null && 'iat' in tokenPayload) {
      expect(Number(tokenPayload.iat) * 1000).toBeGreaterThanOrEqual(before - 1000);
      expect(Number(tokenPayload.iat) * 1000).toBeLessThanOrEqual(issued + 1000);
    } else {
      throw new Error('QR token payload is missing server-issued iat.');
    }
  });

  it('closes the session and exposes the 2-hour auto-commit and 24-hour review anchors', async () => {
    queueQueryRows([{
      id: '90',
      status: 'CLOSED',
      closed_at: '2026-12-28T10:00:00.000Z',
    }]);

    const response = await request(app)
      .patch('/api/sessions/90/close')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.session).toMatchObject({
      status: 'CLOSED',
      auto_commit_at: expect.any(String),
      review_until: expect.any(String),
    });
    expect(hasQueryContaining("INTERVAL '2 hours'")).toBe(true);
    expect(hasQueryContaining("INTERVAL '24 hours'")).toBe(true);
  });

  it('returns live and campus-synced attendance with the required student roster fields', async () => {
    queueQueryRows([{
      items: [
        {
          matricule_number: 'LMUI-26-0001',
          fullname: 'Test Student',
          dept_name: 'Computing',
          level: 400,
          status: 'PRESENT',
          source: 'ONLINE_REALTIME',
        },
        {
          matricule_number: 'LMUI-26-0002',
          fullname: 'Offline Student',
          dept_name: 'Computing',
          level: 400,
          status: 'PRESENT',
          source: 'OFFLINE_CAMPUS_SYNC',
        },
      ],
    }]);

    const response = await request(app)
      .get('/api/sessions/90/attendance')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`);

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({
        matricule_number: expect.any(String),
        fullname: expect.any(String),
        dept_name: expect.any(String),
        level: expect.any(Number),
        source: 'ONLINE_REALTIME',
      }),
      expect.objectContaining({
        matricule_number: expect.any(String),
        fullname: expect.any(String),
        dept_name: expect.any(String),
        level: expect.any(Number),
        source: 'OFFLINE_CAMPUS_SYNC',
      }),
    ]));
  });
});
