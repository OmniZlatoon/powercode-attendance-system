import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  app,
  hasQueryContainingValue,
  queryMock,
  resetDatabaseMocks,
  staffToken,
} from './backendTestSupport';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'lecturer-review-contract-secret-at-least-32-bytes');
  resetDatabaseMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('lecturer attendance review contracts', () => {
  it.each([
    ['approve', 'PRESENT'],
    ['reject', 'REJECTED'],
  ] as const)('allows a lecturer to %s a review-required record with a reason', async (_action, decision) => {
    const response = await request(app)
      .patch('/api/attendance/55/review')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send({ decision, reason_note: 'Reviewed evidence against class roster.' });

    expect(response.status).toBe(200);
    expect(response.body.attendance).toMatchObject({
      id: '55',
      status: decision,
    });
    expect(hasQueryContainingValue('audit.security_audit_logs', '20')).toBe(true);
  });

  it.each(['', '   ', undefined])(
    'rejects a missing or empty reason_note with validation error',
    async (reasonNote) => {
      const body = reasonNote === undefined
        ? { decision: 'PRESENT' }
        : { decision: 'PRESENT', reason_note: reasonNote };
      const response = await request(app)
        .patch('/api/attendance/55/review')
        .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
        .send(body);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('INVALID_REQUEST');
      expect(queryMock).not.toHaveBeenCalled();
    },
  );

  it('prevents a lecturer from reviewing attendance from another lecturer session', async () => {
    const response = await request(app)
      .patch('/api/attendance/55/review')
      .set('authorization', `Bearer ${staffToken('LECTURER', '20')}`)
      .send({ decision: 'PRESENT', reason_note: 'Cross-session attempt.' });

    expect(response.status).toBe(403);
    expect(queryMock).not.toHaveBeenCalled();
  });
});
