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

export async function isIpWithinCampusNetwork(
  ipAddress: string,
  baseline: CampusWifiBaseline,
): Promise<boolean> {
  if (!isIP(ipAddress)) return false;
  const result = await pool.query<{ allowed: boolean }>(
    'SELECT $1::inet <<= ANY($2::cidr[]) AS allowed',
    [ipAddress, getCampusCidrs(baseline)],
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
