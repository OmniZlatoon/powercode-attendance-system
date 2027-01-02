import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  app,
  queryMock,
  hasQueryContaining,
  queueQueryRows,
  resetDatabaseMocks,
  staffToken,
} from './backendTestSupport';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'admin-audit-contract-secret-at-least-32-bytes');
  resetDatabaseMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('manual exceptions and immutable audit contracts', () => {
  it('creates an audited manual check-in for a student with an unsupported or broken device', async () => {
    queueQueryRows([{
      id: 'attendance-90',
      matricule_number: 'LMUI-26-0001',
      session_code: 'SESSION-90',
      status: 'PRESENT',
      source: 'MANUAL_EXCEPTION',
      reason_note: 'UNSUPPORTED device after university ID check.',
    }]);

    const response = await request(app)
      .post('/api/attendance/manual-exception')
      .set('authorization', `Bearer ${staffToken('ADMIN', '10')}`)
      .send({
        matricule_number: 'LMUI-26-0001',
        session_code: 'SESSION-90',
        reason_note: 'UNSUPPORTED device after university ID check.',
      });

    expect(response.status).toBe(201);
    expect(response.body.attendance).toMatchObject({
      matricule_number: 'LMUI-26-0001',
      session_code: 'SESSION-90',
      source: 'MANUAL_EXCEPTION',
    });
    expect(hasQueryContaining('audit.security_audit_logs')).toBe(true);
  });

  it.each([
    [{ matricule_number: 'LMUI-26-0001', session_code: 'SESSION-90' }],
    [{ matricule_number: 'LMUI-26-0001', session_code: 'SESSION-90', reason_note: '   ' }],
  ])('requires a non-empty reason_note for manual check-in', async (payload) => {
    const response = await request(app)
      .post('/api/attendance/manual-exception')
      .set('authorization', `Bearer ${staffToken('ADMIN', '10')}`)
      .send(payload);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it.each(['KEY_REVOCATION', 'KEY_INVALIDATION_CLEARED', 'MANUAL_EXCEPTION'] as const)(
    'lists append-only security audit records filtered by %s',
    async (eventType) => {
      queueQueryRows([{
        id: 'audit-1',
        actor_id: '10',
        actor_type: 'STAFF',
        event_type: eventType,
        outcome: 'SUCCESS',
        created_at: '2026-12-28T10:00:00.000Z',
      }]);

      const response = await request(app)
        .get('/api/audit')
        .set('authorization', `Bearer ${staffToken('ADMIN', '10')}`)
        .query({ event_type: eventType });

      expect(response.status).toBe(200);
      expect(response.body.items).toEqual([
        expect.objectContaining({ event_type: eventType, actor_type: 'STAFF' }),
      ]);
    },
  );

  it.each(['put', 'patch', 'delete'] as const)(
    'does not expose %s operations on the audit collection',
    async (method) => {
      const response = await request(app)[method]('/api/audit')
        .set('authorization', `Bearer ${staffToken('SUPER_ADMIN', '1')}`)
        .send({ event_type: 'MUTATE_AUDIT' });

      expect(response.status).toBe(404);
      expect(queryMock).not.toHaveBeenCalled();
    },
  );
});
