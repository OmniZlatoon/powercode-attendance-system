export type AuditActorType = 'STUDENT' | 'STAFF' | 'SYSTEM';

export interface SecurityAuditEvent {
  id: string;
  actor_id: string;
  actor_type: AuditActorType;
  event_type: string;
  outcome: string;
  reason_code: string | null;
  created_at: string;
}
