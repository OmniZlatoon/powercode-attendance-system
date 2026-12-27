import type { CampusWifiBaseline } from './campus-baseline';
import { HttpError } from '../../../middleware/http-error';

export type PresenceSignal = 'VERIFIED' | 'REVIEW_REQUIRED' | 'REJECTED';

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
}

export interface LectureHallGeofence {
  latitude: number;
  longitude: number;
  radiusM: number;
}

export interface PresenceDecision {
  status: 'PRESENT' | 'REVIEW_REQUIRED' | 'REJECTED';
  gps_verified: boolean | null;
  wifi_verified: boolean | null;
}

const EARTH_RADIUS_METERS = 6_371_000;
/** Allowed geofence radius, set per lecture hall (product decision, 2026-12-27). */
export const MIN_GEOFENCE_RADIUS_M = 10;
export const MAX_GEOFENCE_RADIUS_M = 50;

function validCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseGpsFix(value: unknown): GpsFix | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    throw new HttpError(400, 'INVALID_GPS_FIX', 'The GPS fix is invalid.');
  }

  const { latitude, longitude } = value;
  const accuracy = value.accuracyM;
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !validCoordinate(latitude, longitude) ||
    (accuracy !== undefined &&
      accuracy !== null &&
      (typeof accuracy !== 'number' ||
        !Number.isFinite(accuracy) ||
        accuracy < 0))
  ) {
    throw new HttpError(400, 'INVALID_GPS_FIX', 'The GPS fix is invalid.');
  }

  return {
    latitude,
    longitude,
    accuracyM: typeof accuracy === 'number' ? accuracy : null,
  };
}

export function haversineDistanceMeters(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const deltaLatitude = toRadians(latitudeB - latitudeA);
  const deltaLongitude = toRadians(longitudeB - longitudeA);
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(deltaLongitude / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Decides location by distance alone (product decision, 2026-12-27): the
 * Haversine distance from the scan-time fix to the hall's centre point is
 * compared with the hall's radius. The phone's reported accuracy is accepted
 * as input but deliberately not used. Only a missing or unusable fix, or an
 * invalid geofence, is sent to review.
 */
export function evaluateGpsPresence(
  fix: GpsFix | null,
  geofence: LectureHallGeofence,
): PresenceSignal {
  if (
    !fix ||
    !validCoordinate(fix.latitude, fix.longitude) ||
    !validCoordinate(geofence.latitude, geofence.longitude) ||
    !Number.isInteger(geofence.radiusM) ||
    geofence.radiusM < MIN_GEOFENCE_RADIUS_M ||
    geofence.radiusM > MAX_GEOFENCE_RADIUS_M
  ) {
    return 'REVIEW_REQUIRED';
  }

  const distance = haversineDistanceMeters(
    fix.latitude,
    fix.longitude,
    geofence.latitude,
    geofence.longitude,
  );
  return distance <= geofence.radiusM ? 'VERIFIED' : 'REJECTED';
}

function normalizeBssid(value: string | undefined): string | null {
  if (!value || !/^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(value)) {
    return null;
  }
  return value.toLowerCase();
}

/**
 * Evaluates the Common School Wi-Fi signal against the approved networks
 * for the session's lecture hall.
 *
 * VERIFIED needs both the server-observed source IP inside the campus or
 * session network and a client-reported SSID/BSSID pair from the approved
 * baseline. REJECTED is returned only when the evidence conclusively fails:
 * the request arrives from outside the campus network and the client reports
 * either no Wi-Fi connection or a non-campus SSID. Everything else, including
 * missing evidence or contradictory claims, is REVIEW_REQUIRED.
 */
export function evaluateWifiPresence(input: {
  serverIpInCampus: boolean;
  connected?: boolean;
  observedSsid?: string;
  observedBssid?: string;
  baseline: CampusWifiBaseline;
}): PresenceSignal {
  // With no approved network for this hall, Wi-Fi evidence cannot be judged.
  if (input.baseline.networks.length === 0) return 'REVIEW_REQUIRED';

  const campusSsid =
    input.observedSsid !== undefined &&
    input.baseline.networks.some((network) => network.ssid === input.observedSsid);

  if (!input.serverIpInCampus) {
    const conclusivelyOffCampus =
      input.connected === false ||
      (input.connected === true && input.observedSsid !== undefined && !campusSsid);
    return conclusivelyOffCampus ? 'REJECTED' : 'REVIEW_REQUIRED';
  }

  const bssid = normalizeBssid(input.observedBssid);
  if (!input.observedSsid || !bssid) return 'REVIEW_REQUIRED';

  // Several approved networks may share one SSID (one per building, say).
  return input.baseline.networks.some(
    (network) => network.ssid === input.observedSsid && network.bssids.includes(bssid),
  )
    ? 'VERIFIED'
    : 'REVIEW_REQUIRED';
}

/**
 * Applies the SRS FR-20 verdict: PRESENT only when both signals are verified,
 * REJECTED only when both are conclusively rejected, and REVIEW_REQUIRED for
 * any mixed, missing, or inconclusive combination.
 */
export function combinePresenceSignals(
  gps: PresenceSignal,
  wifi: PresenceSignal,
): PresenceDecision {
  const status =
    gps === 'VERIFIED' && wifi === 'VERIFIED'
      ? 'PRESENT'
      : gps === 'REJECTED' && wifi === 'REJECTED'
        ? 'REJECTED'
        : 'REVIEW_REQUIRED';

  return {
    status,
    gps_verified: gps === 'VERIFIED' ? true : gps === 'REJECTED' ? false : null,
    wifi_verified: wifi === 'VERIFIED' ? true : wifi === 'REJECTED' ? false : null,
  };
}
