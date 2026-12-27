import { isIP } from 'node:net';
import { pool } from '../../../db/pool';
import { getCampusCidrs, type CampusWifiBaseline } from './campus-baseline';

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
  const cidrs = getCampusCidrs(baseline);
  if (!sourceIp || cidrs.length === 0) return false;
  const result = await pool.query<{ allowed: boolean }>(
    'SELECT $1::inet <<= ANY($2::cidr[]) AS allowed',
    [sourceIp, cidrs],
  );
  return result.rows[0]?.allowed === true;
}
