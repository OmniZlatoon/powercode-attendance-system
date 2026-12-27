import type { PoolClient } from 'pg';

/** Appends a staff governance event for lecture halls and campus networks. */
export async function auditCampusChange(
  client: Pick<PoolClient, 'query'>,
  actorStaffId: string,
  eventType: string,
  reasonCode: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await client.query(
    `INSERT INTO audit.security_audit_logs
       (actor_id, actor_type, event_type, outcome, reason_code, metadata_json)
     VALUES ($1, 'STAFF', $2, 'SUCCESS', $3, $4::jsonb)`,
    [actorStaffId, eventType, reasonCode, JSON.stringify(metadata)],
  );
}
