import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), connect: vi.fn(async () => client), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);

type Role = 'LECTURER' | 'ADMIN' | 'SUPER_ADMIN';
const bearer = (role: Role = 'ADMIN') =>
  `Bearer ${createStaffAccessToken({ staff_id: '1', role }).token}`;

const NOW = new Date('2026-12-27T10:00:00.000Z');
const wifiRow = {
  id: '4',
  ssid: 'Test Campus',
  bssids: ['02:11:22:33:44:55'],
  cidrs: ['192.0.2.0/24'],
  is_active: true,
  lecture_hall_ids: ['3'],
  created_at: NOW,
  updated_at: NOW,
};
const hallRow = {
  id: '3',
  hall_name: 'Hall A',
  latitude: 4.153412,
  longitude: 9.242318,
  geofence_radius_m: 13,
  is_active: true,
  networks: [{ id: '4', ssid: 'Test Campus', is_active: true }],
  created_at: NOW,
  updated_at: NOW,
};

/** Scripted transaction: control statements succeed, others replay `results`. */
function scriptTransaction(...results: { rows: unknown[]; rowCount?: number }[]): void {
  client.query.mockImplementation(async (sql: string) => {
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql)) return { rows: [] };
    const next = results.shift();
    if (!next) throw new Error(`Unexpected query: ${sql}`);
    return next;
  });
}

const statements = () => client.query.mock.calls.map((call) => String(call[0]));
const auditEvents = () =>
  client.query.mock.calls
    .filter((call) => String(call[0]).includes('audit.security_audit_logs'))
    .map((call) => (call[1] as unknown[])[1]);

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'campus-test-secret-with-at-least-thirty-two-characters');
  queryMock.mockReset();
  client.query.mockReset();
  client.release.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('access control', () => {
  it.each([
    ['get', '/api/wifi-configs'],
    ['post', '/api/wifi-configs'],
    ['patch', '/api/wifi-configs/4'],
    ['delete', '/api/wifi-configs/4'],
    ['post', '/api/lecture-halls'],
    ['get', '/api/lecture-halls/3'],
    ['patch', '/api/lecture-halls/3'],
    ['delete', '/api/lecture-halls/3'],
    ['post', '/api/lecture-halls/3/networks/4'],
    ['delete', '/api/lecture-halls/3/networks/4'],
  ] as const)('refuses a lecturer on %s %s', async (method, url) => {
    const response = await request(app)[method](url).set('authorization', bearer('LECTURER')).send({});
    expect(response.status).toBe(403);
    expect(queryMock).not.toHaveBeenCalled();
    expect(client.query).not.toHaveBeenCalled();
  });

  it('refuses students and anonymous callers', async () => {
    const student = `Bearer ${createStudentAccessToken('LMUI-26-0001').token}`;
    expect((await request(app).get('/api/lecture-halls').set('authorization', student)).status).toBe(403);
    expect((await request(app).get('/api/lecture-halls')).status).toBe(401);
    expect((await request(app).get('/api/wifi-configs')).status).toBe(401);
  });
});

describe('lecture hall listing', () => {
  it('gives lecturers active halls without coordinates or networks', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '3', hall_name: 'Hall A', geofence_radius_m: 13 }],
    } as never);

    const response = await request(app).get('/api/lecture-halls').set('authorization', bearer('LECTURER'));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [{ id: '3', hall_name: 'Hall A', geofence_radius_m: 13 }] });
    expect(String(queryMock.mock.calls[0][0])).toContain('is_active = TRUE');
    expect(String(queryMock.mock.calls[0][0])).not.toContain('latitude');
  });

  it('gives admins every hall with location and networks', async () => {
    queryMock.mockResolvedValueOnce({ rows: [hallRow] } as never);

    const response = await request(app).get('/api/lecture-halls').set('authorization', bearer('SUPER_ADMIN'));

    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({
      latitude: 4.153412,
      geofence_radius_m: 13,
      networks: [{ id: '4', ssid: 'Test Campus' }],
      created_at: NOW.toISOString(),
    });
  });
});

describe('POST /api/lecture-halls', () => {
  const body = {
    hall_name: '  Hall A ',
    latitude: 4.1534123,
    longitude: 9.2423181,
    geofence_radius_m: 13,
    wifi_config_ids: ['4'],
  };

  it('creates a hall, links networks, and audits it', async () => {
    scriptTransaction(
      { rows: [] }, // name lock
      { rows: [] }, // name free
      { rows: [{ id: '4' }] }, // networks exist
      { rows: [{ id: '3' }] }, // insert hall
      { rows: [], rowCount: 1 }, // links
      { rows: [] }, // audit
      { rows: [hallRow] }, // read back
    );

    const response = await request(app).post('/api/lecture-halls').set('authorization', bearer()).send(body);

    expect(response.status).toBe(201);
    expect(response.body.lecture_hall.hall_name).toBe('Hall A');
    const insert = client.query.mock.calls.find((call) => String(call[0]).includes('INSERT INTO campus.lecture_halls'));
    expect(insert?.[1]).toEqual(['Hall A', 4.153412, 9.242318, 13, true]);
    expect(auditEvents()).toEqual(['LECTURE_HALL_CREATE']);
    expect(statements().at(-1)).toBe('COMMIT');
  });

  it('returns 409 for a name already used, ignoring capitals', async () => {
    scriptTransaction({ rows: [] }, { rows: [{ '?column?': 1 }] });
    const response = await request(app).post('/api/lecture-halls').set('authorization', bearer()).send(body);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('LECTURE_HALL_NAME_EXISTS');
  });

  it('returns 422 when a listed network does not exist', async () => {
    scriptTransaction({ rows: [] }, { rows: [] }, { rows: [] });
    const response = await request(app).post('/api/lecture-halls').set('authorization', bearer()).send(body);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('WIFI_CONFIG_NOT_FOUND');
    expect(statements().some((sql) => sql.includes('INSERT'))).toBe(false);
  });

  it.each([
    [{ ...body, geofence_radius_m: 9 }],
    [{ ...body, geofence_radius_m: 51 }],
    [{ ...body, geofence_radius_m: 12.5 }],
    [{ ...body, latitude: 91 }],
    [{ ...body, longitude: '9.24' }],
    [{ ...body, hall_name: '   ' }],
    [{ ...body, wifi_config_ids: ['x'] }],
    [{ ...body, accuracy: 5 }],
  ])('rejects %j', async (payload) => {
    const response = await request(app).post('/api/lecture-halls').set('authorization', bearer()).send(payload);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(client.query).not.toHaveBeenCalled();
  });
});

describe('PATCH and DELETE /api/lecture-halls/:hall_id', () => {
  it('updates only the sent fields', async () => {
    scriptTransaction({ rows: [{ '?column?': 1 }] }, { rows: [] }, { rows: [] }, { rows: [{ ...hallRow, geofence_radius_m: 15 }] });
    const response = await request(app)
      .patch('/api/lecture-halls/3')
      .set('authorization', bearer())
      .send({ geofence_radius_m: 15 });

    expect(response.status).toBe(200);
    expect(response.body.lecture_hall.geofence_radius_m).toBe(15);
    const update = client.query.mock.calls.find((call) => String(call[0]).startsWith('UPDATE campus.lecture_halls'));
    expect(update?.[1]).toEqual(['3', null, null, null, 15, null]);
    expect(auditEvents()).toEqual(['LECTURE_HALL_UPDATE']);
  });

  it('refuses to delete a hall that sessions were opened in', async () => {
    scriptTransaction({ rows: [{ '?column?': 1 }] }, { rows: [{ '?column?': 1 }] });
    const response = await request(app).delete('/api/lecture-halls/3').set('authorization', bearer());
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('LECTURE_HALL_HAS_SESSIONS');
    expect(statements().some((sql) => sql.startsWith('DELETE'))).toBe(false);
  });

  it('deletes an unused hall with its links', async () => {
    scriptTransaction(
      { rows: [{ '?column?': 1 }] },
      { rows: [] },
      { rows: [hallRow] },
      { rows: [], rowCount: 2 },
      { rows: [], rowCount: 1 },
      { rows: [] },
    );
    const response = await request(app).delete('/api/lecture-halls/3').set('authorization', bearer());
    expect(response.status).toBe(200);
    expect(response.body.removed_network_links).toBe(2);
    expect(auditEvents()).toEqual(['LECTURE_HALL_DELETE']);
  });

  it('returns 404 for a missing hall and 400 for a bad ID', async () => {
    scriptTransaction({ rows: [] });
    expect((await request(app).patch('/api/lecture-halls/3').set('authorization', bearer()).send({ is_active: false })).status).toBe(404);
    const bad = await request(app).get('/api/lecture-halls/0').set('authorization', bearer());
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_HALL_ID');
  });
});

describe('hall-network links', () => {
  it('returns 201 for a new link and 200 when it already exists', async () => {
    scriptTransaction({ rows: [{ hall: 1, config: 1 }] }, { rows: [], rowCount: 1 }, { rows: [] });
    const created = await request(app).post('/api/lecture-halls/3/networks/4').set('authorization', bearer());
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ link: { hall_id: '3', wifi_config_id: '4' } });

    client.query.mockReset();
    scriptTransaction({ rows: [{ hall: 1, config: 1 }] }, { rows: [], rowCount: 0 });
    const repeat = await request(app).post('/api/lecture-halls/3/networks/4').set('authorization', bearer());
    expect(repeat.status).toBe(200);
    expect(auditEvents()).toEqual([]);
  });

  it('returns 404 when the hall or network is missing', async () => {
    scriptTransaction({ rows: [{ hall: 1, config: null }] });
    const response = await request(app).post('/api/lecture-halls/3/networks/4').set('authorization', bearer());
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('HALL_OR_WIFI_CONFIG_NOT_FOUND');
  });

  it('unlinks, or returns 404 when there was no link', async () => {
    scriptTransaction({ rows: [], rowCount: 1 }, { rows: [] });
    expect((await request(app).delete('/api/lecture-halls/3/networks/4').set('authorization', bearer())).status).toBe(200);
    client.query.mockReset();
    scriptTransaction({ rows: [], rowCount: 0 });
    const missing = await request(app).delete('/api/lecture-halls/3/networks/4').set('authorization', bearer());
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('LINK_NOT_FOUND');
  });
});

describe('Wi-Fi configs', () => {
  const body = { ssid: ' Test Campus ', bssids: ['02:11:22:33:44:AA', '02:11:22:33:44:aa'], cidrs: ['192.0.2.0/24'] };

  it('creates a network with normalized SSID and BSSIDs', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ cidrs: ['192.0.2.0/24'] }] } as never);
    scriptTransaction(
      { rows: [] }, // lock
      { rows: [] }, // BSSID free
      { rows: [{ id: '4' }] }, // insert
      { rows: [] }, // audit
      { rows: [wifiRow] }, // read back
    );
    const response = await request(app).post('/api/wifi-configs').set('authorization', bearer('SUPER_ADMIN')).send(body);

    expect(response.status).toBe(201);
    expect(response.body.wifi_config).toMatchObject({ id: '4', lecture_hall_ids: ['3'] });
    const insert = client.query.mock.calls.find((call) => String(call[0]).includes('INSERT INTO campus.wifi_configs'));
    expect(insert?.[1]).toEqual(['Test Campus', ['02:11:22:33:44:aa'], ['192.0.2.0/24'], true]);
    expect(auditEvents()).toEqual(['WIFI_CONFIG_CREATE']);
    // Audit metadata records counts, not the network identifiers themselves.
    const audit = client.query.mock.calls.find((call) => String(call[0]).includes('audit.security_audit_logs'));
    expect(String((audit?.[1] as unknown[])[3])).not.toContain('02:11');
  });

  it('returns 409 when an access point belongs to another network', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ cidrs: ['192.0.2.0/24'] }] } as never);
    scriptTransaction({ rows: [] }, { rows: [{ '?column?': 1 }] });
    const response = await request(app).post('/api/wifi-configs').set('authorization', bearer()).send(body);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BSSID_ALREADY_CONFIGURED');
  });

  it('returns 400 for a range with host bits set', async () => {
    queryMock.mockRejectedValueOnce(Object.assign(new Error('invalid cidr value'), { code: '22P02' }));
    const response = await request(app)
      .post('/api/wifi-configs')
      .set('authorization', bearer())
      .send({ ...body, cidrs: ['192.0.2.5/24'] });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_CIDR');
    expect(client.query).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...body, ssid: '' }],
    [{ ...body, ssid: 'x'.repeat(33) }],
    [{ ...body, bssids: [] }],
    [{ ...body, bssids: ['ff:ff:ff:ff:ff:ff'] }],
    [{ ...body, cidrs: ['0.0.0.0/0'] }],
    [{ ...body, cidrs: '192.0.2.0/24' }],
    [{ ...body, password: 'secret' }],
  ])('rejects %j', async (payload) => {
    const response = await request(app).post('/api/wifi-configs').set('authorization', bearer()).send(payload);
    expect(response.status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });

  it('deletes a network and its hall links', async () => {
    scriptTransaction(
      { rows: [{ '?column?': 1 }] },
      { rows: [wifiRow] },
      { rows: [], rowCount: 1 },
      { rows: [], rowCount: 1 },
      { rows: [] },
    );
    const response = await request(app).delete('/api/wifi-configs/4').set('authorization', bearer());
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ removed_hall_links: 1, wifi_config: { id: '4', lecture_hall_ids: [] } });
    expect(auditEvents()).toEqual(['WIFI_CONFIG_DELETE']);
  });

  it('requires at least one field to update', async () => {
    const response = await request(app).patch('/api/wifi-configs/4').set('authorization', bearer()).send({});
    expect(response.status).toBe(400);
  });
});
