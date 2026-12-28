import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStudentAccessToken } from '../../identity/models/access-token';

const app = createApp();
const studentToken = () => {
  vi.stubEnv('JWT_SECRET', 'offline-sync-test-secret-with-thirty-two-bytes');
  return createStudentAccessToken('LMUI-26-0001').token;
};

describe('offline attendance synchronization requirements', () => {
  it('fails closed when no campus network is configured', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({ rows: [] } as never);
    const response = await request(app)
      .post('/api/attendance/verify')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({
        sync_mode: 'OFFLINE_CAMPUS_SYNC',
        campus_wifi: true,
        source_ip: '10.0.0.10',
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('CAMPUS_BASELINE_NOT_CONFIGURED');
  });

  it('does not accept manual exception as an ordinary verification', async () => {
    const response = await request(app)
      .post('/api/attendance/manual-exception')
      .send({
        matricule_number: 'STU-001',
        session_id: '12',
        sync_mode: 'MANUAL_EXCEPTION',
      });

    expect(response.status).toBe(501);
  });

  it('does not simulate successful mobile-data synchronization', async () => {
    const response = await request(app)
      .post('/api/attendance/verify')
      .send({
        sync_mode: 'OFFLINE_CAMPUS_SYNC',
        campus_wifi: false,
        source_ip: '203.0.113.10',
      });

    expect(response.body).not.toHaveProperty('status', 'PRESENT');
  });
});
