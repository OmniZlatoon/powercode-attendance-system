import { HttpError } from '../../../middleware/http-error';
import {
  isCidrSyntaxValid,
  isValidBssid,
  isValidSsid,
} from '../../attendance/models/campus-baseline';
import {
  MAX_GEOFENCE_RADIUS_M,
  MIN_GEOFENCE_RADIUS_M,
} from '../../attendance/models/presence-evaluator';
import type { LectureHallChanges, LectureHallInput } from '../models/lecture-halls.model';
import type { WifiConfigChanges, WifiConfigInput } from '../models/wifi-configs.model';

const DECIMAL_ID = /^[1-9]\d{0,18}$/;
const MAX_LIST = 64;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(message: string): never {
  throw new HttpError(400, 'INVALID_REQUEST', message);
}

export function parsePathId(value: unknown, code: string, label: string): string {
  if (typeof value !== 'string' || !DECIMAL_ID.test(value)) {
    throw new HttpError(400, code, `A valid ${label} is required.`);
  }
  return value;
}

function onlyFields(body: Record<string, unknown>, allowed: string[]): void {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) invalid(`Unknown field(s): ${unknown.join(', ')}.`);
}

function parseSsid(value: unknown): string {
  const ssid = typeof value === 'string' ? value.trim() : value;
  if (!isValidSsid(ssid)) invalid('ssid must be 1-32 bytes of text without control characters.');
  return ssid;
}

function parseBssids(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_LIST ||
    !value.every(isValidBssid)
  ) {
    invalid(`bssids must be 1-${MAX_LIST} access-point addresses such as "02:11:22:33:44:55".`);
  }
  return [...new Set((value as string[]).map((bssid) => bssid.toLowerCase()))];
}

function parseCidrs(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_LIST ||
    !value.every(isCidrSyntaxValid)
  ) {
    invalid(`cidrs must be 1-${MAX_LIST} address ranges such as "192.168.1.0/24".`);
  }
  return value as string[];
}

function parseActive(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid('is_active must be true or false.');
  return value;
}

export function parseWifiConfigCreate(body: unknown): WifiConfigInput {
  if (!isRecord(body)) invalid('A JSON object is required.');
  onlyFields(body, ['ssid', 'bssids', 'cidrs', 'is_active']);
  return {
    ssid: parseSsid(body.ssid),
    bssids: parseBssids(body.bssids),
    cidrs: parseCidrs(body.cidrs),
    ...(body.is_active !== undefined ? { is_active: parseActive(body.is_active) } : {}),
  };
}

export function parseWifiConfigUpdate(body: unknown): WifiConfigChanges {
  if (!isRecord(body)) invalid('A JSON object is required.');
  onlyFields(body, ['ssid', 'bssids', 'cidrs', 'is_active']);
  if (Object.keys(body).length === 0) invalid('Send at least one field to change.');
  const changes: WifiConfigChanges = {};
  if ('ssid' in body) changes.ssid = parseSsid(body.ssid);
  if ('bssids' in body) changes.bssids = parseBssids(body.bssids);
  if ('cidrs' in body) changes.cidrs = parseCidrs(body.cidrs);
  if ('is_active' in body) changes.is_active = parseActive(body.is_active);
  return changes;
}

function parseHallName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 120) invalid('hall_name must be 1-120 characters.');
  return name;
}

function parseCoordinate(value: unknown, field: string, limit: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) {
    invalid(`${field} must be a number between -${limit} and ${limit}.`);
  }
  // Stored with 6 decimal places (about 0.1 m).
  return Math.round(value * 1e6) / 1e6;
}

function parseRadius(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < MIN_GEOFENCE_RADIUS_M ||
    value > MAX_GEOFENCE_RADIUS_M
  ) {
    invalid(
      `geofence_radius_m must be a whole number from ${MIN_GEOFENCE_RADIUS_M} to ${MAX_GEOFENCE_RADIUS_M}.`,
    );
  }
  return value;
}

function parseIdList(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_LIST ||
    !value.every((id) => typeof id === 'string' && DECIMAL_ID.test(id))
  ) {
    invalid(`wifi_config_ids must be a list of up to ${MAX_LIST} network IDs.`);
  }
  return value as string[];
}

export function parseLectureHallCreate(body: unknown): LectureHallInput {
  if (!isRecord(body)) invalid('A JSON object is required.');
  onlyFields(body, [
    'hall_name',
    'latitude',
    'longitude',
    'geofence_radius_m',
    'is_active',
    'wifi_config_ids',
  ]);
  return {
    hall_name: parseHallName(body.hall_name),
    latitude: parseCoordinate(body.latitude, 'latitude', 90),
    longitude: parseCoordinate(body.longitude, 'longitude', 180),
    geofence_radius_m: parseRadius(body.geofence_radius_m),
    ...(body.is_active !== undefined ? { is_active: parseActive(body.is_active) } : {}),
    ...(body.wifi_config_ids !== undefined
      ? { wifi_config_ids: parseIdList(body.wifi_config_ids) }
      : {}),
  };
}

export function parseLectureHallUpdate(body: unknown): LectureHallChanges {
  if (!isRecord(body)) invalid('A JSON object is required.');
  onlyFields(body, ['hall_name', 'latitude', 'longitude', 'geofence_radius_m', 'is_active']);
  if (Object.keys(body).length === 0) invalid('Send at least one field to change.');
  const changes: LectureHallChanges = {};
  if ('hall_name' in body) changes.hall_name = parseHallName(body.hall_name);
  if ('latitude' in body) changes.latitude = parseCoordinate(body.latitude, 'latitude', 90);
  if ('longitude' in body) changes.longitude = parseCoordinate(body.longitude, 'longitude', 180);
  if ('geofence_radius_m' in body) changes.geofence_radius_m = parseRadius(body.geofence_radius_m);
  if ('is_active' in body) changes.is_active = parseActive(body.is_active);
  return changes;
}
