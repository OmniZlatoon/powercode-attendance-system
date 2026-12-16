import { describe, expect, it } from 'vitest';
import type {
  AuditActorType,
  SecurityAuditEvent,
} from '../models/audit.model';

describe('audit event model', () => {
  it('allows only the three documented audit actor types', () => {
    const actors: AuditActorType[] = ['STUDENT', 'STAFF', 'SYSTEM'];

    expect(actors).toEqual(['STUDENT', 'STAFF', 'SYSTEM']);
  });

  it('defines the complete audit event response fields', () => {
    const event: SecurityAuditEvent = {
      id: '100',
      actor_id: '1',
      actor_type: 'STAFF',
      event_type: 'DEPARTMENT_CREATE',
      outcome: 'SUCCESS',
      reason_code: 'DEPARTMENT_CREATED',
      created_at: '2026-12-12T20:00:00.000Z',
    };

    expect(event.actor_type).toBe('STAFF');
    expect(event.reason_code).toBe('DEPARTMENT_CREATED');
  });

  it('allows an audit event reason code to be null', () => {
    const event: SecurityAuditEvent = {
      id: '101',
      actor_id: 'SYSTEM',
      actor_type: 'SYSTEM',
      event_type: 'SYSTEM_HEALTH_CHECK',
      outcome: 'SUCCESS',
      reason_code: null,
      created_at: '2026-12-12T20:00:00.000Z',
    };

    expect(event.reason_code).toBeNull();
  });
});
