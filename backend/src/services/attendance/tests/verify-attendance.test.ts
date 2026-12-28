import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../../identity/models/access-token';
import {
  campusWifi,
  configureTestEnvironment,
  createDeviceKey,
  insideGps,
  mockTransactionClient,
  openSession,
  outsideGps,
  testCampusNetworkRows,
} from './attendance-fixtures';

const queryMock = vi.mocked(pool.query);
const connectMock = vi.mocked(pool.connect);
const matricule = 'LMUI-26-0001';
const studentToken = () => createStudentAccessToken(matricule).token;

interface Scenario {
  challenge?: unknown[];
  device?: unknown[];
  session?: unknown[];
  inserted?: unknown[];
  networks?: unknown[];
  sourceAllowed?: boolean;
}

function setup(scenario: Scenario = {}) {
  const nonce = randomBytes(32);
  const key = createDeviceKey();
  const tx = mockTransactionClient((sql, params) => {
    if (sql.includes('FROM attendance.authentication_challenges') && sql.includes('FOR UPDATE')) {
      return {
        rows: scenario.challenge ?? [
          { session_id: '12', device_id: '31', nonce_bytes: nonce, consumed: false, expired: false },
        ],
      };
    }
    if (sql.includes('UPDATE attendance.authentication_challenges')) return { rows: [] };
    if (sql.includes('FROM devices.biometric_devices')) {
      return { rows: scenario.device ?? [{ public_key_pem: key.publicKeyPem }] };
    }
    if (sql.includes('FROM sessions.attendance_sessions')) {
      return { rows: scenario.session ?? [openSession] };
    }
    if (sql.includes('FROM campus.wifi_configs')) {
      return { rows: scenario.networks ?? testCampusNetworkRows };
    }
    if (sql.includes('::inet <<= ANY')) {
      return { rows: [{ allowed: scenario.sourceAllowed ?? true }] };
    }
    if (sql.includes('INSERT INTO attendance.attendance_records')) {
      if (scenario.inserted) return { rows: scenario.inserted };
      return {
        rows: [
          {
            id: '900',
            session_id: '12',
            sync_mode: 'ONLINE_REALTIME',
            status: params?.[6],
            signature_verified: true,
            gps_verified: params?.[4],
            wifi_verified: params?.[5],
            scanned_at: new Date('2026-12-27T08:00:00Z'),
            recorded_at: new Date('2026-12-27T08:00:02Z'),
          },
        ],
      };
    }
    if (sql.includes('INSERT INTO audit.security_audit_logs')) return { rows: [] };
    return undefined;
  });
  connectMock.mockResolvedValue(tx.client as never);
  const auditReasons = () =>
    tx.statements
      .filter(({ sql }) => sql.includes('INSERT INTO audit.security_audit_logs'))
      .map(({ params }) => [params?.[3], params?.[4]]);
  return { tx, nonce, key, auditReasons };
}

function body(signature: string, overrides: Record<string, unknown> = {}) {
  return {
    sync_mode: 'ONLINE_REALTIME',
    challenge_id: '501',
    signature,
    gps: insideGps,
    wifi: campusWifi,
    ...overrides,
  };
}

async function verify(payload: unknown, token = studentToken()) {
  return request(createApp())
    .post('/api/attendance/verify')
    .set('authorization', `Bearer ${token}`)
    .send(payload as object);
}

beforeEach(() => {
  configureTestEnvironment();
  queryMock.mockReset();
  connectMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('POST /api/attendance/verify (online)', () => {
  it('records PRESENT when the signature, geofence, and campus Wi-Fi all verify', async () => {
    const { tx, nonce, key, auditReasons } = setup();

    const response = await verify(body(key.sign(nonce)));

    expect(response.status).toBe(201);
    expect(response.body.attendance).toEqual({
      id: '900',
      session_id: '12',
      sync_mode: 'ONLINE_REALTIME',
      status: 'PRESENT',
      signature_verified: true,
      gps_verified: true,
      wifi_verified: true,
      scanned_at: '2026-12-27T08:00:00.000Z',
      recorded_at: '2026-12-27T08:00:02.000Z',
    });
    expect(tx.ran('UPDATE attendance.authentication_challenges')).toBe(true);
    expect(tx.ran('COMMIT')).toBe(true);
    expect(auditReasons()).toEqual([['SUCCESS', 'PRESENT']]);
    expect(response.headers['server-timing']).toMatch(/^app;dur=\d+(\.\d)?$/);
  });

  it('keeps the approved network name only when Wi-Fi verified the scan', async () => {
    const verified = setup();
    await verify(body(verified.key.sign(verified.nonce)));
    const insert = verified.tx.statements.find(({ sql }) =>
      sql.includes('INSERT INTO attendance.attendance_records'),
    );
    expect(insert?.sql).toContain('verified_wifi_ssid');
    expect(insert?.params?.[7]).toBe(campusWifi.ssid);

    const offCampus = setup({ sourceAllowed: false });
    await verify(body(offCampus.key.sign(offCampus.nonce)));
    const unverified = offCampus.tx.statements.find(({ sql }) =>
      sql.includes('INSERT INTO attendance.attendance_records'),
    );
    expect(unverified?.params?.[7]).toBeNull();
  });

  it('does not return or log raw GPS or Wi-Fi identifiers', async () => {
    const { tx, nonce, key } = setup();

    const response = await verify(body(key.sign(nonce)));
    const audit = tx.statements.find(({ sql }) => sql.includes('audit.security_audit_logs'));

    for (const text of [JSON.stringify(response.body), JSON.stringify(audit?.params)]) {
      expect(text).not.toContain('Test Campus');
      expect(text).not.toContain('02:11:22:33:44:55');
      expect(text).not.toContain(String(insideGps.latitude));
    }
  });

  it('signs the decoded nonce bytes, not the base64url text', async () => {
    const { nonce, key, auditReasons } = setup();

    const response = await verify(
      body(key.sign(Buffer.from(nonce.toString('base64url'), 'utf8'))),
    );

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_ATTENDANCE_SIGNATURE');
    expect(auditReasons()).toEqual([['FAILURE', 'INVALID_SIGNATURE']]);
  });

  it('consumes the challenge and commits the audit event when the signature is invalid', async () => {
    const { tx, nonce, auditReasons } = setup();
    const attacker = createDeviceKey();

    const response = await verify(body(attacker.sign(nonce)));

    expect(response.status).toBe(401);
    expect(tx.ran('UPDATE attendance.authentication_challenges')).toBe(true);
    expect(tx.ran('INSERT INTO attendance.attendance_records')).toBe(false);
    expect(tx.ran('COMMIT')).toBe(true);
    expect(tx.ran('ROLLBACK')).toBe(false);
    expect(auditReasons()).toEqual([['FAILURE', 'INVALID_SIGNATURE']]);
  });

  it.each([
    [
      'an unknown or other student’s challenge',
      { challenge: [] },
      404,
      'CHALLENGE_NOT_FOUND',
      'CHALLENGE_NOT_FOUND',
    ],
    [
      'a replayed challenge',
      { challenge: [{ session_id: '12', device_id: '31', nonce_bytes: Buffer.alloc(32), consumed: true, expired: false }] },
      409,
      'CHALLENGE_ALREADY_USED',
      'CHALLENGE_REPLAY',
    ],
    [
      'an expired challenge',
      { challenge: [{ session_id: '12', device_id: '31', nonce_bytes: Buffer.alloc(32), consumed: false, expired: true }] },
      409,
      'CHALLENGE_EXPIRED',
      'CHALLENGE_EXPIRED',
    ],
    ['a revoked or replaced device', { device: [] }, 403, 'ACTIVE_DEVICE_REQUIRED', 'DEVICE_NOT_ACTIVE'],
    ['a closed session', { session: [{ ...openSession, status: 'CLOSED' }] }, 409, 'SESSION_NOT_OPEN', 'SESSION_NOT_OPEN'],
    ['a second record for the session', { inserted: [] }, 409, 'ATTENDANCE_ALREADY_RECORDED', 'DUPLICATE_ATTENDANCE'],
  ] as const)('rejects %s with an audit event and no attendance', async (_label, scenario, status, code, reason) => {
    const { tx, nonce, key, auditReasons } = setup(scenario as unknown as Scenario);

    const response = await verify(body(key.sign(nonce)));

    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
    expect(response.body).not.toHaveProperty('attendance');
    expect(auditReasons()).toEqual([['FAILURE', reason]]);
    expect(tx.ran('COMMIT')).toBe(true);
  });

  it('routes missing presence evidence to REVIEW_REQUIRED instead of PRESENT', async () => {
    const { nonce, key } = setup();

    const response = await verify(body(key.sign(nonce), { gps: null, wifi: null }));

    expect(response.status).toBe(201);
    expect(response.body.attendance).toMatchObject({
      status: 'REVIEW_REQUIRED',
      gps_verified: null,
      wifi_verified: null,
    });
  });

  it('routes mixed signals to REVIEW_REQUIRED', async () => {
    const { nonce, key } = setup();

    const response = await verify(body(key.sign(nonce), { gps: outsideGps }));

    expect(response.body.attendance).toMatchObject({
      status: 'REVIEW_REQUIRED',
      gps_verified: false,
      wifi_verified: true,
    });
  });

  it('records REJECTED only when GPS and Wi-Fi both conclusively fail', async () => {
    const { nonce, key } = setup({ sourceAllowed: false });

    const response = await verify(
      body(key.sign(nonce), {
        gps: outsideGps,
        wifi: { connected: false, ssid: null, bssid: null },
      }),
    );

    expect(response.body.attendance).toMatchObject({
      status: 'REJECTED',
      gps_verified: false,
      wifi_verified: false,
    });
  });

  it('does not trust client Wi-Fi claims when the request is off campus', async () => {
    const { nonce, key } = setup({ sourceAllowed: false });

    const response = await verify(body(key.sign(nonce)));

    expect(response.body.attendance).toMatchObject({
      status: 'REVIEW_REQUIRED',
      wifi_verified: null,
    });
  });

  it('checks Wi-Fi against the networks linked to the session hall', async () => {
    const { tx, nonce, key } = setup();

    await verify(body(key.sign(nonce)));

    expect(tx.paramsOf('FROM campus.wifi_configs')).toEqual(['3']);
    expect(tx.paramsOf('::inet <<= ANY')?.[1]).toEqual(['192.0.2.0/24']);
  });

  it('uses the stored subnet and every network for a session opened before halls', async () => {
    const { tx, nonce, key } = setup({
      session: [{ ...openSession, hall_id: null, wifi_subnet: '198.51.100.0/24' }],
    });

    const response = await verify(body(key.sign(nonce)));

    expect(response.status).toBe(201);
    expect(tx.paramsOf('FROM campus.wifi_configs')).toEqual([]);
    expect(tx.paramsOf('::inet <<= ANY')?.[1]).toEqual(['198.51.100.0/24']);
  });

  it('decides location by distance alone, ignoring a poor accuracy figure', async () => {
    const { nonce, key } = setup();

    const response = await verify(
      body(key.sign(nonce), { gps: { ...insideGps, accuracyM: 90 } }),
    );

    expect(response.body.attendance).toMatchObject({ gps_verified: true, status: 'PRESENT' });
  });

  it('rejects a staff token', async () => {
    const response = await verify(
      body('MEUCIQDexample'),
      createStaffAccessToken({ staff_id: '7', role: 'LECTURER' }).token,
    );

    expect(response.status).toBe(403);
    expect(connectMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing challenge ID', { challenge_id: undefined }, 'INVALID_CHALLENGE_ID'],
    ['a non-decimal challenge ID', { challenge_id: 'abc' }, 'INVALID_CHALLENGE_ID'],
    ['a malformed signature', { signature: 'not base64!' }, 'INVALID_ATTENDANCE_SIGNATURE_FORMAT'],
    ['an out-of-range latitude', { gps: { latitude: 91, longitude: 0, accuracyM: 3 } }, 'INVALID_GPS_FIX'],
    ['GPS without accuracy', { gps: { latitude: 4, longitude: 9 } }, 'INVALID_GPS_FIX'],
    ['a malformed BSSID', { wifi: { connected: true, ssid: 'x', bssid: 'zz' } }, 'INVALID_WIFI_EVIDENCE'],
    ['an unexpected field', { gps_verified: true }, 'INVALID_ATTENDANCE_VERIFICATION'],
    ['a missing Wi-Fi field', { wifi: undefined }, 'INVALID_ATTENDANCE_VERIFICATION'],
  ])('rejects %s without touching the database', async (_label, overrides, code) => {
    const response = await verify(body('AQEBAQEBAQEBAQEBAQEBAQ==', overrides));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(code);
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('sends Wi-Fi to review when the hall has no approved network', async () => {
    const { tx, nonce, key } = setup({ networks: [] });

    const response = await verify(
      body(key.sign(nonce), { wifi: { connected: false, ssid: null, bssid: null } }),
    );

    expect(response.status).toBe(201);
    expect(response.body.attendance).toMatchObject({
      status: 'REVIEW_REQUIRED',
      gps_verified: true,
      wifi_verified: null,
    });
    expect(tx.ran('::inet <<= ANY')).toBe(false);
  });

  it('rolls back when the database fails mid-verification', async () => {
    const { tx, nonce, key } = setup();
    tx.client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('INSERT INTO attendance.attendance_records')) {
        throw new Error('connection reset');
      }
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ session_id: '12', device_id: '31', nonce_bytes: nonce, consumed: false, expired: false }] };
      }
      if (sql.includes('FROM devices.biometric_devices')) return { rows: [{ public_key_pem: key.publicKeyPem }] };
      if (sql.includes('FROM sessions.attendance_sessions')) return { rows: [openSession] };
      if (sql.includes('::inet')) return { rows: [{ allowed: true }] };
      return { rows: [] };
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await verify(body(key.sign(nonce)));

    expect(response.status).toBe(500);
    expect(tx.client.query.mock.calls.map(([sql]) => sql)).toContain('ROLLBACK');
    expect(tx.client.query.mock.calls.map(([sql]) => sql)).not.toContain('COMMIT');
  });
});
