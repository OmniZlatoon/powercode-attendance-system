import type { PoolClient } from 'pg';
import { pool } from '../../../db/pool';
import { withTransaction } from '../../../db/with-transaction';
import { auditCampusChange } from './campus-audit';

type Queryable = Pick<PoolClient, 'query'>;

export interface WifiConfig {
  id: string;
  ssid: string;
  bssids: string[];
  cidrs: string[];
  is_active: boolean;
  lecture_hall_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface WifiConfigInput {
  ssid: string;
  bssids: string[];
  cidrs: string[];
  is_active?: boolean;
}

export type WifiConfigChanges = Partial<WifiConfigInput>;

export type WifiConfigWriteError = 'NOT_FOUND' | 'BSSID_CONFLICT' | 'INVALID_CIDR';

// Serializes writers so two configs can never claim the same access point.
const BSSID_LOCK_KEY = 'campus.wifi_configs.bssids';

const SELECT_WIFI_CONFIG = `
  SELECT config.id::text,
         config.ssid,
         config.bssids,
         config.cidrs::text[] AS cidrs,
         config.is_active,
         COALESCE(
           ARRAY(SELECT link.hall_id::text
                   FROM campus.lecture_hall_networks AS link
                  WHERE link.wifi_config_id = config.id
                  ORDER BY link.hall_id),
           ARRAY[]::text[]
         ) AS lecture_hall_ids,
         config.created_at,
         config.updated_at
    FROM campus.wifi_configs AS config`;

type WifiConfigRow = Omit<WifiConfig, 'created_at' | 'updated_at'> & {
  created_at: Date | string;
  updated_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toWifiConfig(row: WifiConfigRow): WifiConfig {
  return { ...row, created_at: toIso(row.created_at), updated_at: toIso(row.updated_at) };
}

function isInvalidCidrError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === '22P02' || error.code === '22023')
  );
}

/**
 * Canonicalizes address ranges with PostgreSQL (`192.168.1.0/24`). A range
 * with host bits set, such as `192.168.1.5/24`, is refused rather than
 * silently widened. Runs outside any transaction: a failed statement would
 * abort the transaction it ran in.
 */
async function canonicalCidrs(db: Queryable, cidrs: string[]): Promise<string[] | null> {
  try {
    const result = await db.query<{ cidrs: string[] }>(
      'SELECT ARRAY(SELECT DISTINCT unnest($1::cidr[])::text ORDER BY 1) AS cidrs',
      [cidrs],
    );
    return result.rows[0]?.cidrs ?? null;
  } catch (error) {
    if (isInvalidCidrError(error)) return null;
    throw error;
  }
}

async function bssidTakenElsewhere(
  db: Queryable,
  bssids: string[],
  exceptId: string | null,
): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM campus.wifi_configs
      WHERE bssids && $1::text[]
        AND ($2::bigint IS NULL OR id <> $2::bigint)
      LIMIT 1`,
    [bssids, exceptId],
  );
  return result.rows.length > 0;
}

async function selectWifiConfig(db: Queryable, id: string): Promise<WifiConfig | null> {
  const result = await db.query<WifiConfigRow>(`${SELECT_WIFI_CONFIG} WHERE config.id = $1::bigint`, [id]);
  return result.rows[0] ? toWifiConfig(result.rows[0]) : null;
}

export async function listWifiConfigs(): Promise<WifiConfig[]> {
  const result = await pool.query<WifiConfigRow>(`${SELECT_WIFI_CONFIG} ORDER BY config.ssid, config.id`);
  return result.rows.map(toWifiConfig);
}

export async function getWifiConfig(id: string): Promise<WifiConfig | null> {
  return selectWifiConfig(pool, id);
}

export async function createWifiConfig(
  input: WifiConfigInput,
  actorStaffId: string,
): Promise<WifiConfig | WifiConfigWriteError> {
  const cidrs = await canonicalCidrs(pool, input.cidrs);
  if (!cidrs) return 'INVALID_CIDR';
  return withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [BSSID_LOCK_KEY]);
    if (await bssidTakenElsewhere(client, input.bssids, null)) return 'BSSID_CONFLICT';

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO campus.wifi_configs (ssid, bssids, cidrs, is_active)
       VALUES ($1, $2::text[], $3::cidr[], $4)
       RETURNING id::text`,
      [input.ssid, input.bssids, cidrs, input.is_active ?? true],
    );
    const id = inserted.rows[0].id;
    await auditCampusChange(client, actorStaffId, 'WIFI_CONFIG_CREATE', 'WIFI_CONFIG_CREATED', {
      wifi_config_id: id,
      bssid_count: input.bssids.length,
      cidr_count: cidrs.length,
    });
    return (await selectWifiConfig(client, id)) as WifiConfig;
  });
}

export async function updateWifiConfig(
  id: string,
  changes: WifiConfigChanges,
  actorStaffId: string,
): Promise<WifiConfig | WifiConfigWriteError> {
  let cidrs: string[] | null = null;
  if (changes.cidrs) {
    cidrs = await canonicalCidrs(pool, changes.cidrs);
    if (!cidrs) return 'INVALID_CIDR';
  }
  return withTransaction(async (client) => {
    if (changes.bssids) {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [BSSID_LOCK_KEY]);
    }
    const current = await client.query(
      'SELECT 1 FROM campus.wifi_configs WHERE id = $1::bigint FOR UPDATE',
      [id],
    );
    if (current.rows.length === 0) return 'NOT_FOUND';
    if (changes.bssids && (await bssidTakenElsewhere(client, changes.bssids, id))) {
      return 'BSSID_CONFLICT';
    }

    await client.query(
      `UPDATE campus.wifi_configs
          SET ssid = COALESCE($2, ssid),
              bssids = COALESCE($3::text[], bssids),
              cidrs = COALESCE($4::cidr[], cidrs),
              is_active = COALESCE($5, is_active),
              updated_at = now()
        WHERE id = $1::bigint`,
      [id, changes.ssid ?? null, changes.bssids ?? null, cidrs, changes.is_active ?? null],
    );
    await auditCampusChange(client, actorStaffId, 'WIFI_CONFIG_UPDATE', 'WIFI_CONFIG_UPDATED', {
      wifi_config_id: id,
      changed_fields: Object.keys(changes).sort(),
    });
    return (await selectWifiConfig(client, id)) as WifiConfig;
  });
}

/**
 * Deletes a network and its links to lecture halls. Sessions do not store a
 * network, so attendance already recorded is unaffected.
 */
export async function deleteWifiConfig(
  id: string,
  actorStaffId: string,
): Promise<{ wifi_config: WifiConfig; removed_hall_links: number } | 'NOT_FOUND'> {
  return withTransaction(async (client) => {
    const locked = await client.query(
      'SELECT 1 FROM campus.wifi_configs WHERE id = $1::bigint FOR UPDATE',
      [id],
    );
    if (locked.rows.length === 0) return 'NOT_FOUND';
    const config = (await selectWifiConfig(client, id)) as WifiConfig;

    const links = await client.query(
      'DELETE FROM campus.lecture_hall_networks WHERE wifi_config_id = $1::bigint',
      [id],
    );
    await client.query('DELETE FROM campus.wifi_configs WHERE id = $1::bigint', [id]);
    const removed = links.rowCount ?? 0;
    await auditCampusChange(client, actorStaffId, 'WIFI_CONFIG_DELETE', 'WIFI_CONFIG_DELETED', {
      wifi_config_id: id,
      removed_hall_links: removed,
    });
    return { wifi_config: { ...config, lecture_hall_ids: [] }, removed_hall_links: removed };
  });
}
