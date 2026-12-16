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

describe('attendance review and manual exception requirements', () => {
  it('treats lecturer review as planned', async () => {
    const response = await request(app)
      .patch('/api/attendance/42/review')
      .send({ decision: 'PRESENT', reason: 'GPS evidence approved' });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not permit review without a valid implementation', async () => {
    const response = await request(app)
      .patch('/api/attendance/not-a-record/review')
      .send({});

    expect(response.status).toBe(501);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('treats manual exception as planned for ADMIN or SUPER_ADMIN', async () => {
    const response = await request(app)
      .post('/api/attendance/manual-exception')
      .set('authorization', 'Bearer admin-token')
      .send({
        matricule_number: 'STU-001',
        session_id: '12',
        reason: 'Verified broken biometric sensor',
      });

    expect(response.status).toBe(501);
    expect(queryMock).not.toHaveBeenCalled();
  });
});
