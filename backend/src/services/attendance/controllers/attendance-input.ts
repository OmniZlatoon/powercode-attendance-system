import { HttpError } from '../../../middleware/http-error';
import type { GpsFix } from '../models/presence-evaluator';

export interface WifiEvidence {
  connected: boolean;
  ssid: string | null;
  bssid: string | null;
}

export interface AttendanceChallengeInput {
  qr_token: string;
}

export interface OnlineVerificationInput {
  sync_mode: 'ONLINE_REALTIME';
  challenge_id: string;
  signature: string;
  gps: GpsFix | null;
  wifi: WifiEvidence | null;
}

const DECIMAL_ID = /^[1-9]\d{0,18}$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const BSSID = /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
const MAX_QR_TOKEN_LENGTH = 2048;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function invalid(code: string, message: string): never {
  throw new HttpError(400, code, message);
}

export function parseDecimalId(value: unknown, code: string, message: string): string {
  if (
    typeof value !== 'string' ||
    !DECIMAL_ID.test(value) ||
    BigInt(value) > 9_223_372_036_854_775_807n
  ) {
    invalid(code, message);
  }
  return value;
}

export function parseAttendanceChallengeInput(value: unknown): AttendanceChallengeInput {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['qr_token']) ||
    typeof value.qr_token !== 'string' ||
    value.qr_token.length === 0 ||
    value.qr_token.length > MAX_QR_TOKEN_LENGTH
  ) {
    invalid('INVALID_ATTENDANCE_CHALLENGE', 'A scanned QR token is required.');
  }
  return { qr_token: value.qr_token };
}

function parseGps(value: unknown): GpsFix | null {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['latitude', 'longitude', 'accuracyM']) ||
    !('accuracyM' in value) ||
    typeof value.latitude !== 'number' ||
    typeof value.longitude !== 'number' ||
    !Number.isFinite(value.latitude) ||
    !Number.isFinite(value.longitude) ||
    value.latitude < -90 ||
    value.latitude > 90 ||
    value.longitude < -180 ||
    value.longitude > 180 ||
    (value.accuracyM !== null &&
      (typeof value.accuracyM !== 'number' ||
        !Number.isFinite(value.accuracyM) ||
        value.accuracyM < 0))
  ) {
    invalid('INVALID_GPS_FIX', 'The GPS evidence is invalid.');
  }
  return {
    latitude: value.latitude,
    longitude: value.longitude,
    accuracyM: value.accuracyM as number | null,
  };
}

function parseWifi(value: unknown): WifiEvidence | null {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['connected', 'ssid', 'bssid']) ||
    typeof value.connected !== 'boolean' ||
    !('ssid' in value) ||
    !('bssid' in value) ||
    (value.ssid !== null &&
      (typeof value.ssid !== 'string' ||
        value.ssid.length === 0 ||
        Buffer.byteLength(value.ssid, 'utf8') > 32 ||
        /[\u0000-\u001f\u007f]/.test(value.ssid))) ||
    (value.bssid !== null &&
      (typeof value.bssid !== 'string' || !BSSID.test(value.bssid)))
  ) {
    invalid('INVALID_WIFI_EVIDENCE', 'The Wi-Fi evidence is invalid.');
  }
  return {
    connected: value.connected,
    ssid: value.ssid as string | null,
    bssid: value.bssid === null ? null : (value.bssid as string).toLowerCase(),
  };
}

function parseSignature(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length < 12 ||
    value.length > 128 ||
    !BASE64.test(value) ||
    Buffer.from(value, 'base64').toString('base64') !== value
  ) {
    invalid('INVALID_ATTENDANCE_SIGNATURE_FORMAT', 'The attendance signature is malformed.');
  }
  return value;
}

/**
 * Parses an attendance verification request. Offline bundles are routed
 * separately; this parser accepts the ONLINE_REALTIME contract only.
 */
export function parseOnlineVerificationInput(value: unknown): OnlineVerificationInput {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ['sync_mode', 'challenge_id', 'signature', 'gps', 'wifi']) ||
    value.sync_mode !== 'ONLINE_REALTIME' ||
    !('gps' in value) ||
    !('wifi' in value)
  ) {
    invalid('INVALID_ATTENDANCE_VERIFICATION', 'The attendance verification request is invalid.');
  }
  return {
    sync_mode: 'ONLINE_REALTIME',
    challenge_id: parseDecimalId(
      value.challenge_id,
      'INVALID_CHALLENGE_ID',
      'The challenge ID is invalid.',
    ),
    signature: parseSignature(value.signature),
    gps: parseGps(value.gps),
    wifi: parseWifi(value.wifi),
  };
}

export interface HistoryPagination {
  limit: number;
  offset: number;
}

function parsePageValue(
  value: unknown,
  defaultValue: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,15})$/.test(value)) {
    return invalid('INVALID_PAGINATION', 'Pagination parameters are invalid.');
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    return invalid('INVALID_PAGINATION', 'Pagination parameters are invalid.');
  }
  return parsed;
}

/** Parses `limit` (1-100, default 50) and `offset` (>= 0, default 0). */
export function parseHistoryPagination(query: unknown): HistoryPagination {
  const values = isRecord(query) ? query : {};
  return {
    limit: parsePageValue(values.limit, 50, 1, 100),
    offset: parsePageValue(values.offset, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}
