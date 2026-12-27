import { generateKeyPairSync, sign } from 'node:crypto';
import { vi } from 'vitest';

/** Rows of `campus.wifi_configs` linked to the test session's hall. */
export const testCampusNetworkRows = [
  { ssid: 'Test Campus', bssids: ['02:11:22:33:44:55'], cidrs: ['192.0.2.0/24'] },
];

export const campusWifi = {
  connected: true,
  ssid: 'Test Campus',
  bssid: '02:11:22:33:44:55',
};

/** A GPS fix at the session's hall centre. */
export const insideGps = { latitude: 4.1558, longitude: 9.2312, accuracyM: 5 };
/** Roughly 1 km north of the hall; outside any allowed radius. */
export const outsideGps = { latitude: 4.1648, longitude: 9.2312, accuracyM: 5 };

export const openSession = {
  status: 'OPEN',
  room_lat: 4.1558,
  room_lng: 9.2312,
  geofence_radius_m: 13,
  wifi_subnet: null,
  hall_id: '3',
};

export function configureTestEnvironment(): void {
  const { privateKey } = generateKeyPairSync('ed25519');
  vi.stubEnv('JWT_SECRET', 'attendance-test-secret-with-at-least-thirty-two-bytes');
  vi.stubEnv('QR_SIGNING_KEY_ID', 'attendance-test-kid');
  vi.stubEnv(
    'QR_SIGNING_PRIVATE_KEY',
    privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  );
  vi.stubEnv('QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON', '');
  vi.stubEnv('TRUSTED_PROXY_CIDRS', '');
  vi.stubEnv('TRUST_PROXY', 'false');
}

export function createDeviceKey() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    publicKeyPem,
    sign: (bytes: Buffer) => sign('sha256', bytes, pair.privateKey).toString('base64'),
  };
}

export type QueryHandler = (
  sql: string,
  params: unknown[] | undefined,
) => { rows: unknown[] } | undefined;

/**
 * Builds a mocked transaction client. Each statement is passed to `handler`;
 * BEGIN/COMMIT/ROLLBACK are recorded and answered automatically.
 */
export function mockTransactionClient(handler: QueryHandler) {
  const statements: Array<{ sql: string; params: unknown[] | undefined }> = [];
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    statements.push({ sql, params });
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    const result = handler(sql, params);
    if (!result) throw new Error(`Unexpected query: ${sql}`);
    return result;
  });
  const release = vi.fn();
  return {
    client: { query, release },
    statements,
    ran: (fragment: string) => statements.some(({ sql }) => sql.includes(fragment)),
    paramsOf: (fragment: string) =>
      statements.find(({ sql }) => sql.includes(fragment))?.params,
  };
}
