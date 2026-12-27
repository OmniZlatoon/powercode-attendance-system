import { isIP } from 'node:net';
import type { PoolClient } from 'pg';

/**
 * Approved campus Wi-Fi networks. Since migration 010 these come from the
 * governed `campus.wifi_configs` table (managed by ADMIN and SUPER_ADMIN),
 * not from environment variables.
 */
export interface CampusWifiNetwork {
  ssid: string;
  bssids: string[];
  cidrs: string[];
}

export interface CampusWifiBaseline {
  networks: CampusWifiNetwork[];
}

type Queryable = Pick<PoolClient, 'query'>;

/** A unicast, non-zero, non-broadcast access-point MAC address. */
export function isValidBssid(value: unknown): value is string {
  if (typeof value !== 'string' || !/^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(value)) {
    return false;
  }

  const octets = value.split(':').map((octet) => Number.parseInt(octet, 16));
  const isMulticast = (octets[0] & 1) === 1;
  const isAllZero = octets.every((octet) => octet === 0);
  const isBroadcast = octets.every((octet) => octet === 255);
  return !isMulticast && !isAllZero && !isBroadcast;
}

/** CIDR syntax with a non-zero prefix, so a range can never cover every address. */
export function isCidrSyntaxValid(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const [address, prefix, ...extra] = value.split('/');
  const version = isIP(address);
  const prefixLength = Number(prefix);
  const maxPrefix = version === 4 ? 32 : version === 6 ? 128 : 0;

  return (
    extra.length === 0 &&
    version !== 0 &&
    /^(0|[1-9]\d*)$/.test(prefix ?? '') &&
    Number.isInteger(prefixLength) &&
    prefixLength > 0 &&
    prefixLength <= maxPrefix
  );
}

/** An SSID of 1-32 UTF-8 bytes without control characters. */
export function isValidSsid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    Buffer.byteLength(value, 'utf8') <= 32 &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

export function getCampusCidrs(baseline: CampusWifiBaseline): string[] {
  return [...new Set(baseline.networks.flatMap((network) => network.cidrs))];
}

/**
 * Loads the active approved networks. With a hall ID, only the networks
 * linked to that hall are returned; without one, every active network (used
 * by the offline campus gate and by sessions opened before lecture halls).
 */
export async function loadCampusWifiBaseline(
  db: Queryable,
  hallId: string | null = null,
): Promise<CampusWifiBaseline> {
  const result = await db.query<{ ssid: string; bssids: string[]; cidrs: string[] }>(
    hallId === null
      ? `SELECT ssid, bssids, cidrs::text[] AS cidrs
           FROM campus.wifi_configs
          WHERE is_active = TRUE
          ORDER BY id`
      : `SELECT config.ssid, config.bssids, config.cidrs::text[] AS cidrs
           FROM campus.wifi_configs AS config
           JOIN campus.lecture_hall_networks AS link
             ON link.wifi_config_id = config.id
          WHERE link.hall_id = $1::bigint
            AND config.is_active = TRUE
          ORDER BY config.id`,
    hallId === null ? [] : [hallId],
  );
  return {
    networks: result.rows.map((row) => ({
      ssid: row.ssid,
      bssids: row.bssids.map((bssid) => bssid.toLowerCase()),
      cidrs: row.cidrs,
    })),
  };
}

/**
 * Campus Wi-Fi used to be configured through CAMPUS_WIFI_BASELINE_JSON. That
 * variable is now ignored; say so instead of silently dropping it.
 */
export function warnIfLegacyBaselineConfigured(
  env: NodeJS.ProcessEnv = process.env,
  log: (message: string) => void = console.warn,
): void {
  if (env.CAMPUS_WIFI_BASELINE_JSON?.trim()) {
    log(
      'CAMPUS_WIFI_BASELINE_JSON is no longer used and is ignored. Configure campus networks with /api/wifi-configs and link them to lecture halls.',
    );
  }
}
