import { isIP } from 'node:net';
import type { PoolClient } from 'pg';
import { pool } from '../../../db/pool';
import type { CampusWifiBaseline } from './campus-baseline';
import { getCampusCidrs } from './campus-baseline';

function isInvalidNetworkInput(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === '22P02' || error.code === '22023')
  );
}

export async function validateCampusWifiBaseline(
  baseline: CampusWifiBaseline,
): Promise<void> {
  try {
    await pool.query(
      'SELECT unnest($1::text[])::cidr AS cidr',
      [getCampusCidrs(baseline)],
    );
  } catch (error) {
    if (isInvalidNetworkInput(error)) {
      throw new Error(
        'CAMPUS_WIFI_BASELINE_JSON contains an invalid PostgreSQL CIDR value.',
      );
    }
    throw error;
  }
}

/**
 * Converts an IPv4-mapped IPv6 address (such as `::ffff:192.0.2.10`, which a
 * dual-stack Node server reports for IPv4 clients) to plain IPv4. PostgreSQL
 * never matches the mapped form against an IPv4 CIDR. Returns null for a
 * value that is not an IP address.
 */
export function normalizeSourceIp(ipAddress: string | undefined): string | null {
  if (!ipAddress) return null;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ipAddress);
  const candidate = mapped ? mapped[1] : ipAddress;
  return isIP(candidate) ? candidate : null;
}

export async function isIpWithinCampusNetwork(
  ipAddress: string,
  baseline: CampusWifiBaseline,
): Promise<boolean> {
  const sourceIp = normalizeSourceIp(ipAddress);
  if (!sourceIp) return false;
  const result = await pool.query<{ allowed: boolean }>(
    'SELECT $1::inet <<= ANY($2::cidr[]) AS allowed',
    [sourceIp, getCampusCidrs(baseline)],
  );
  return result.rows[0]?.allowed === true;
}

export async function isSubnetWithinCampusNetwork(
  client: Pick<PoolClient, 'query'>,
  subnet: string,
  baseline: CampusWifiBaseline,
): Promise<boolean> {
  const result = await client.query<{ allowed: boolean }>(
    'SELECT $1::cidr <<= ANY($2::cidr[]) AS allowed',
    [subnet, getCampusCidrs(baseline)],
  );
  return result.rows[0]?.allowed === true;
}
