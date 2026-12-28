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
import { configureTestEnvironment } from './attendance-fixtures';

const queryMock = vi.mocked(pool.query);
const matricule = 'LMUI-26-0001';

function studentToken() {
  return createStudentAccessToken(matricule).token;
}

function historyRow(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id: String(id),
    session_id: String(100 + id),
    sync_mode: 'ONLINE_REALTIME',
    status: 'PRESENT',
    signature_verified: true,
    gps_verified: true,
    wifi_verified: true,
    scanned_at: new Date('2026-12-01T08:00:00.000Z'),
    recorded_at: new Date('2026-12-01T08:00:01.000Z'),
    course_name: 'Software Construction',
    course_code: 'SWE301',
    hall_name: 'Example Hall A',
    wifi_network: 'Example-Campus',
    ...overrides,
  };
}

describe('GET /api/attendance/history', () => {
  const app = createApp();

  beforeEach(() => {
    configureTestEnvironment();
    queryMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects staff tokens without querying PostgreSQL', async () => {
    const token = createStaffAccessToken({ staff_id: '7', role: 'LECTURER' }).token;
    const response = await request(app)
      .get('/api/attendance/history')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('STUDENT_ACCESS_REQUIRED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('returns only the caller’s records with default pagination', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [historyRow(2), historyRow(1, { status: 'REVIEW_REQUIRED', wifi_verified: null })],
    } as never);

    const response = await request(app)
      .get('/api/attendance/history')
      .set('Authorization', `Bearer ${studentToken()}`);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.pagination).toEqual({ limit: 50, offset: 0, has_more: false });
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items[0]).toEqual({
      id: '2',
      session_id: '102',
      sync_mode: 'ONLINE_REALTIME',
      status: 'PRESENT',
      signature_verified: true,
      gps_verified: true,
      wifi_verified: true,
      scanned_at: '2026-12-01T08:00:00.000Z',
      recorded_at: '2026-12-01T08:00:01.000Z',
      course_name: 'Software Construction',
      course_code: 'SWE301',
      hall_name: 'Example Hall A',
      wifi_network: 'Example-Campus',
    });
    expect(response.body.items[1].wifi_verified).toBeNull();

    const [sql, params] = queryMock.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('WHERE record.matricule_number = $1');
    expect(sql).toContain('ORDER BY record.recorded_at DESC');
    expect(params).toEqual([matricule, 51, 0]);
  });

  it('never selects telemetry, device, or challenge columns', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    await request(app)
      .get('/api/attendance/history')
      .set('Authorization', `Bearer ${studentToken()}`);

    const [sql] = queryMock.mock.calls[0] as unknown as [string];
    expect(sql).not.toMatch(
      /device_id|challenge_id|nonce|room_lat|room_lng|latitude|longitude|wifi_subnet|bssid|cidrs|metadata/,
    );
  });

  it('describes where a scan was made by hall and approved network names only', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [historyRow(2), historyRow(1, { hall_name: null, wifi_network: null })],
    } as never);

    const response = await request(app)
      .get('/api/attendance/history')
      .set('Authorization', `Bearer ${studentToken()}`);

    expect(response.body.items[0]).toMatchObject({
      hall_name: 'Example Hall A',
      wifi_network: 'Example-Campus',
    });
    // Sessions opened before lecture halls, and scans Wi-Fi did not verify.
    expect(response.body.items[1]).toMatchObject({ hall_name: null, wifi_network: null });
    const [sql] = queryMock.mock.calls[0] as unknown as [string];
    expect(sql).toContain('LEFT JOIN campus.lecture_halls');
    expect(sql).toContain('record.verified_wifi_ssid AS wifi_network');
  });

  it('drops unexpected row fields instead of echoing them', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [historyRow(1, { device_id: '31', matricule_number: matricule })],
    } as never);

    const response = await request(app)
      .get('/api/attendance/history')
      .set('Authorization', `Bearer ${studentToken()}`);

    expect(response.body.items[0]).not.toHaveProperty('device_id');
    expect(response.body.items[0]).not.toHaveProperty('matricule_number');
  });

  it('reports has_more when an extra row exists', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [historyRow(3), historyRow(2), historyRow(1)],
    } as never);

    const response = await request(app)
      .get('/api/attendance/history?limit=2&offset=4')
      .set('Authorization', `Bearer ${studentToken()}`);

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual(['3', '2']);
    expect(response.body.pagination).toEqual({ limit: 2, offset: 4, has_more: true });
    expect(queryMock.mock.calls[0][1]).toEqual([matricule, 3, 4]);
  });

  it.each([
    ['limit=0'],
    ['limit=101'],
    ['limit=-1'],
    ['limit=abc'],
    ['limit=1.5'],
    ['limit=01'],
    ['offset=-1'],
    ['offset=99999999999999999999'],
    ['limit=1&limit=2'],
  ])('rejects invalid pagination %s', async (query) => {
    const response = await request(app)
      .get(`/api/attendance/history?${query}`)
      .set('Authorization', `Bearer ${studentToken()}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_PAGINATION');
    expect(queryMock).not.toHaveBeenCalled();
  });
});
