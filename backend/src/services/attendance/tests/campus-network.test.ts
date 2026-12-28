import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: {
    query: vi.fn(),
  },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { normalizeSourceIp } from '../models/campus-network.model';
import { createStudentAccessToken } from '../../identity/models/access-token';

const auth = () => `Bearer ${createStudentAccessToken('LMUI-26-0001').token}`;

const queryMock = vi.mocked(pool.query);
/** The gate first loads every active campus network from the database. */
function mockCampusNetworks(): void {
  queryMock.mockResolvedValueOnce({
    rows: [{ ssid: 'Test Campus', bssids: ['02:11:22:33:44:55'], cidrs: ['192.0.2.0/24'] }],
  } as never);
}

beforeEach(() => {
  vi.stubEnv('TRUSTED_PROXY_CIDRS', '');
  vi.stubEnv('TRUST_PROXY', 'false');
  vi.stubEnv('JWT_SECRET', 'campus-network-test-secret-with-thirty-two-bytes');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('offline campus network gate', () => {
  it('does not trust a client-supplied forwarded IP when no proxy is trusted', async () => {
    mockCampusNetworks();
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: false }] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('authorization', auth())
      .set('x-forwarded-for', '192.0.2.25')
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CAMPUS_NETWORK_REQUIRED');
    expect(queryMock.mock.calls[0][0]).toContain('campus.wifi_configs');
    expect(queryMock.mock.calls[1][1]?.[0]).not.toBe('192.0.2.25');
    expect(queryMock.mock.calls[1][1]?.[1]).toEqual(['192.0.2.0/24']);
  });

  it('passes an approved campus source to the offline verifier, which is pending Wave 4', async () => {
    mockCampusNetworks();
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: true }] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('authorization', auth())
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('uses the forwarded client IP only when the immediate proxy is trusted', async () => {
    vi.stubEnv(
      'TRUSTED_PROXY_CIDRS',
      '127.0.0.1/32,::1/128,::ffff:127.0.0.1/128',
    );
    mockCampusNetworks();
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: true }] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('authorization', auth())
      .set('x-forwarded-for', '192.0.2.25')
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(501);
    expect(queryMock.mock.calls[1][1]?.[0]).toBe('192.0.2.25');
  });

  it('does not apply the offline campus gate to online submissions', async () => {
    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('authorization', auth())
      .send({ sync_mode: 'ONLINE_REALTIME' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_ATTENDANCE_VERIFICATION');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('fails closed when no active campus network is configured', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('authorization', auth())
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('CAMPUS_BASELINE_NOT_CONFIGURED');
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it('normalizes IPv4-mapped IPv6 sources so campus IPv4 ranges match', () => {
    expect(normalizeSourceIp('::ffff:192.0.2.10')).toBe('192.0.2.10');
    expect(normalizeSourceIp('::FFFF:192.0.2.10')).toBe('192.0.2.10');
    expect(normalizeSourceIp('192.0.2.10')).toBe('192.0.2.10');
    expect(normalizeSourceIp('2001:db8::1')).toBe('2001:db8::1');
    expect(normalizeSourceIp('not-an-ip')).toBeNull();
    expect(normalizeSourceIp(undefined)).toBeNull();
  });

  it('checks the normalized IPv4 form of a mapped source address', async () => {
    mockCampusNetworks();
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: true }] } as never);

    await request(createApp())
      .post('/api/attendance/verify')
      .set('authorization', auth())
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(String(queryMock.mock.calls[1][1]?.[0])).not.toMatch(/^::ffff:/i);
  });
});
