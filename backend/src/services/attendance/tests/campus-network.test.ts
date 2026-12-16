import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: {
    query: vi.fn(),
  },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';

const queryMock = vi.mocked(pool.query);
const baselineJson = JSON.stringify({
  networks: [
    {
      ssid: 'Test Campus',
      bssids: ['02:11:22:33:44:55'],
      cidrs: ['192.0.2.0/24'],
    },
  ],
});

beforeEach(() => {
  vi.stubEnv('CAMPUS_WIFI_BASELINE_JSON', baselineJson);
  vi.stubEnv('TRUSTED_PROXY_CIDRS', '');
  vi.stubEnv('TRUST_PROXY', 'false');
  queryMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('offline campus network gate', () => {
  it('does not trust a client-supplied forwarded IP when no proxy is trusted', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: false }] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('x-forwarded-for', '192.0.2.25')
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CAMPUS_NETWORK_REQUIRED');
    expect(queryMock.mock.calls[0][1]?.[0]).not.toBe('192.0.2.25');
    expect(queryMock.mock.calls[0][1]?.[1]).toEqual(['192.0.2.0/24']);
  });

  it('passes an approved campus source only to the still-unimplemented verifier', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: true }] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('uses the forwarded client IP only when the immediate proxy is trusted', async () => {
    vi.stubEnv(
      'TRUSTED_PROXY_CIDRS',
      '127.0.0.1/32,::1/128,::ffff:127.0.0.1/128',
    );
    queryMock.mockResolvedValueOnce({ rows: [{ allowed: true }] } as never);

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .set('x-forwarded-for', '192.0.2.25')
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(501);
    expect(queryMock.mock.calls[0][1]?.[0]).toBe('192.0.2.25');
  });

  it('does not apply the offline campus gate to online submissions', async () => {
    const response = await request(createApp())
      .post('/api/attendance/verify')
      .send({ sync_mode: 'ONLINE_REALTIME' });

    expect(response.status).toBe(501);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('fails closed when the approved baseline is absent', async () => {
    vi.stubEnv('CAMPUS_WIFI_BASELINE_JSON', '');

    const response = await request(createApp())
      .post('/api/attendance/verify')
      .send({ sync_mode: 'OFFLINE_CAMPUS_SYNC' });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('CAMPUS_BASELINE_NOT_CONFIGURED');
    expect(queryMock).not.toHaveBeenCalled();
  });
});
