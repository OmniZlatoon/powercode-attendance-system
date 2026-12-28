import type { PoolClient } from 'pg';
import { pool } from '../../../db/pool';
import { withTransaction } from '../../../db/with-transaction';
import { auditCampusChange } from './campus-audit';

type Queryable = Pick<PoolClient, 'query'>;

export interface LinkedNetwork {
  id: string;
  ssid: string;
  is_active: boolean;
}

export interface LectureHall {
  id: string;
  hall_name: string;
  latitude: number;
  longitude: number;
  geofence_radius_m: number;
  is_active: boolean;
  networks: LinkedNetwork[];
  created_at: string;
  updated_at: string;
}

/** What a lecturer needs to pick a hall; no coordinates or network details. */
export interface LectureHallOption {
  id: string;
  hall_name: string;
  geofence_radius_m: number;
}

export interface LectureHallInput {
  hall_name: string;
  latitude: number;
  longitude: number;
  geofence_radius_m: number;
  is_active?: boolean;
  wifi_config_ids?: string[];
}

export type LectureHallChanges = Partial<Omit<LectureHallInput, 'wifi_config_ids'>>;

const HALL_NAME_LOCK = 'campus.lecture_halls.hall_name:';

const SELECT_HALL = `
  SELECT hall.id::text,
         hall.hall_name,
         hall.latitude::float8 AS latitude,
         hall.longitude::float8 AS longitude,
         hall.geofence_radius_m,
         hall.is_active,
         COALESCE(
           (SELECT json_agg(json_build_object(
                      'id', config.id::text,
                      'ssid', config.ssid,
                      'is_active', config.is_active)
                    ORDER BY config.ssid, config.id)
              FROM campus.lecture_hall_networks AS link
              JOIN campus.wifi_configs AS config ON config.id = link.wifi_config_id
             WHERE link.hall_id = hall.id),
           '[]'::json
         ) AS networks,
         hall.created_at,
         hall.updated_at
    FROM campus.lecture_halls AS hall`;

type HallRow = Omit<LectureHall, 'created_at' | 'updated_at'> & {
  created_at: Date | string;
  updated_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toHall(row: HallRow): LectureHall {
  return { ...row, created_at: toIso(row.created_at), updated_at: toIso(row.updated_at) };
}

async function selectHall(db: Queryable, id: string): Promise<LectureHall | null> {
  const result = await db.query<HallRow>(`${SELECT_HALL} WHERE hall.id = $1::bigint`, [id]);
  return result.rows[0] ? toHall(result.rows[0]) : null;
}

async function lockHallName(db: Queryable, hallName: string): Promise<void> {
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    HALL_NAME_LOCK + hallName.toLowerCase(),
  ]);
}

async function nameTaken(db: Queryable, hallName: string, exceptId: string | null): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM campus.lecture_halls
      WHERE lower(hall_name) = lower($1)
        AND ($2::bigint IS NULL OR id <> $2::bigint)`,
    [hallName, exceptId],
  );
  return result.rows.length > 0;
}

export async function listLectureHalls(): Promise<LectureHall[]> {
  const result = await pool.query<HallRow>(`${SELECT_HALL} ORDER BY hall.hall_name, hall.id`);
  return result.rows.map(toHall);
}

export async function listActiveLectureHallOptions(): Promise<LectureHallOption[]> {
  const result = await pool.query<LectureHallOption>(
    `SELECT id::text, hall_name, geofence_radius_m
       FROM campus.lecture_halls
      WHERE is_active = TRUE
      ORDER BY hall_name, id`,
  );
  return result.rows;
}

export async function getLectureHall(id: string): Promise<LectureHall | null> {
  return selectHall(pool, id);
}

export async function createLectureHall(
  input: LectureHallInput,
  actorStaffId: string,
): Promise<LectureHall | 'NAME_CONFLICT' | 'WIFI_CONFIG_NOT_FOUND'> {
  return withTransaction(async (client) => {
    await lockHallName(client, input.hall_name);
    if (await nameTaken(client, input.hall_name, null)) return 'NAME_CONFLICT';

    const networkIds = [...new Set(input.wifi_config_ids ?? [])];
    if (networkIds.length > 0) {
      const found = await client.query(
        'SELECT id FROM campus.wifi_configs WHERE id = ANY($1::bigint[]) FOR SHARE',
        [networkIds],
      );
      if (found.rows.length !== networkIds.length) return 'WIFI_CONFIG_NOT_FOUND';
    }

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO campus.lecture_halls
         (hall_name, latitude, longitude, geofence_radius_m, is_active)
       VALUES ($1, $2::numeric, $3::numeric, $4, $5)
       RETURNING id::text`,
      [input.hall_name, input.latitude, input.longitude, input.geofence_radius_m, input.is_active ?? true],
    );
    const id = inserted.rows[0].id;
    if (networkIds.length > 0) {
      await client.query(
        `INSERT INTO campus.lecture_hall_networks (hall_id, wifi_config_id)
         SELECT $1::bigint, unnest($2::bigint[])`,
        [id, networkIds],
      );
    }
    await auditCampusChange(client, actorStaffId, 'LECTURE_HALL_CREATE', 'LECTURE_HALL_CREATED', {
      hall_id: id,
      geofence_radius_m: input.geofence_radius_m,
      wifi_config_ids: networkIds,
    });
    return (await selectHall(client, id)) as LectureHall;
  });
}

/**
 * Edits a hall. Sessions already opened keep the point and radius they were
 * opened with; only new sessions use the new values.
 */
export async function updateLectureHall(
  id: string,
  changes: LectureHallChanges,
  actorStaffId: string,
): Promise<LectureHall | 'NOT_FOUND' | 'NAME_CONFLICT'> {
  return withTransaction(async (client) => {
    if (changes.hall_name !== undefined) await lockHallName(client, changes.hall_name);
    const current = await client.query(
      'SELECT 1 FROM campus.lecture_halls WHERE id = $1::bigint FOR UPDATE',
      [id],
    );
    if (current.rows.length === 0) return 'NOT_FOUND';
    if (changes.hall_name !== undefined && (await nameTaken(client, changes.hall_name, id))) {
      return 'NAME_CONFLICT';
    }

    await client.query(
      `UPDATE campus.lecture_halls
          SET hall_name = COALESCE($2, hall_name),
              latitude = COALESCE($3::numeric, latitude),
              longitude = COALESCE($4::numeric, longitude),
              geofence_radius_m = COALESCE($5, geofence_radius_m),
              is_active = COALESCE($6, is_active),
              updated_at = now()
        WHERE id = $1::bigint`,
      [
        id,
        changes.hall_name ?? null,
        changes.latitude ?? null,
        changes.longitude ?? null,
        changes.geofence_radius_m ?? null,
        changes.is_active ?? null,
      ],
    );
    await auditCampusChange(client, actorStaffId, 'LECTURE_HALL_UPDATE', 'LECTURE_HALL_UPDATED', {
      hall_id: id,
      changed_fields: Object.keys(changes).sort(),
    });
    return (await selectHall(client, id)) as LectureHall;
  });
}

/**
 * Deletes a hall and its network links. A hall any session was opened in is
 * kept (deactivate it instead), so past sessions stay attributable.
 */
export async function deleteLectureHall(
  id: string,
  actorStaffId: string,
): Promise<{ lecture_hall: LectureHall; removed_network_links: number } | 'NOT_FOUND' | 'HAS_SESSIONS'> {
  return withTransaction(async (client) => {
    // FOR UPDATE conflicts with the key-share lock a new session's foreign
    // key takes, so no session can be opened in this hall meanwhile.
    const locked = await client.query(
      'SELECT 1 FROM campus.lecture_halls WHERE id = $1::bigint FOR UPDATE',
      [id],
    );
    if (locked.rows.length === 0) return 'NOT_FOUND';
    const sessions = await client.query(
      'SELECT 1 FROM sessions.attendance_sessions WHERE hall_id = $1::bigint LIMIT 1',
      [id],
    );
    if (sessions.rows.length > 0) return 'HAS_SESSIONS';

    const hall = (await selectHall(client, id)) as LectureHall;
    const links = await client.query(
      'DELETE FROM campus.lecture_hall_networks WHERE hall_id = $1::bigint',
      [id],
    );
    await client.query('DELETE FROM campus.lecture_halls WHERE id = $1::bigint', [id]);
    const removed = links.rowCount ?? 0;
    await auditCampusChange(client, actorStaffId, 'LECTURE_HALL_DELETE', 'LECTURE_HALL_DELETED', {
      hall_id: id,
      removed_network_links: removed,
    });
    return { lecture_hall: { ...hall, networks: [] }, removed_network_links: removed };
  });
}

/** Links a network to a hall. Linking an existing pair changes nothing. */
export async function linkHallNetwork(
  hallId: string,
  wifiConfigId: string,
  actorStaffId: string,
): Promise<'CREATED' | 'EXISTS' | 'NOT_FOUND'> {
  return withTransaction(async (client) => {
    const found = await client.query(
      `SELECT (SELECT 1 FROM campus.lecture_halls WHERE id = $1::bigint FOR SHARE) AS hall,
              (SELECT 1 FROM campus.wifi_configs WHERE id = $2::bigint FOR SHARE) AS config`,
      [hallId, wifiConfigId],
    );
    const row = found.rows[0] as { hall: number | null; config: number | null } | undefined;
    if (!row?.hall || !row.config) return 'NOT_FOUND';

    const inserted = await client.query(
      `INSERT INTO campus.lecture_hall_networks (hall_id, wifi_config_id)
       VALUES ($1::bigint, $2::bigint)
       ON CONFLICT DO NOTHING`,
      [hallId, wifiConfigId],
    );
    if ((inserted.rowCount ?? 0) === 0) return 'EXISTS';
    await auditCampusChange(client, actorStaffId, 'LECTURE_HALL_NETWORK_LINK', 'NETWORK_LINKED', {
      hall_id: hallId,
      wifi_config_id: wifiConfigId,
    });
    return 'CREATED';
  });
}

export async function unlinkHallNetwork(
  hallId: string,
  wifiConfigId: string,
  actorStaffId: string,
): Promise<boolean> {
  return withTransaction(async (client) => {
    const removed = await client.query(
      `DELETE FROM campus.lecture_hall_networks
        WHERE hall_id = $1::bigint AND wifi_config_id = $2::bigint`,
      [hallId, wifiConfigId],
    );
    if ((removed.rowCount ?? 0) === 0) return false;
    await auditCampusChange(client, actorStaffId, 'LECTURE_HALL_NETWORK_UNLINK', 'NETWORK_UNLINKED', {
      hall_id: hallId,
      wifi_config_id: wifiConfigId,
    });
    return true;
  });
}
