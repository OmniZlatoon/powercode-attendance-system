import { Linking, PermissionsAndroid, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import Geolocation, {
  type GeoError,
  type GeoPosition,
} from 'react-native-geolocation-service';
import type { GpsEvidence, WifiEvidence } from './api';

/**
 * Scan-time presence evidence (FR-12). Only the fields the server contract
 * accepts are produced: one GPS fix (latitude, longitude, accuracy) and the
 * connected Wi-Fi SSID/BSSID. Nothing is stored on the device.
 *
 * A signal the phone cannot provide is sent as `null`; the server then records
 * the attendance as REVIEW_REQUIRED instead of guessing (decision D-02).
 */

export type PresenceSignalStatus =
  | 'captured'
  | 'permission_denied'
  | 'unavailable'
  | 'mock_location';

export type PresenceEvidence = {
  gps: GpsEvidence | null;
  wifi: WifiEvidence | null;
  gpsStatus: PresenceSignalStatus;
  wifiStatus: PresenceSignalStatus;
};

/** `services_off`: iOS reports Location Services switched off for the device. */
export type LocationPermission =
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'services_off';

export type LocationServices = 'on' | 'off' | 'unknown';

export const GPS_FIX_TIMEOUT_MS = 5_000;
/** A fused fix this recent still describes where the phone is now. */
const GPS_MAXIMUM_AGE_MS = 10_000;
const BSSID = /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
/** Android reports this placeholder when the real BSSID is withheld. */
const PLACEHOLDER_BSSIDS = new Set(['02:00:00:00:00:00', '00:00:00:00:00:00']);

let netInfoConfigured = false;

export function configureNetInfo(): void {
  if (netInfoConfigured) return;
  // iOS only returns the SSID when asked to (and when the app holds the
  // Access Wi-Fi Information entitlement); Android ignores this flag.
  NetInfo.configure({ shouldFetchWiFiSSID: true });
  netInfoConfigured = true;
}

/**
 * Asks for precise location before the camera opens, so that no system
 * dialog appears in the middle of a check-in. Android needs precise location
 * both for GPS and to read the Wi-Fi SSID/BSSID.
 */
export async function requestLocationPermission(): Promise<LocationPermission> {
  try {
    if (Platform.OS === 'android') {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        {
          title: 'Location for attendance',
          message:
            'Your location and the classroom Wi-Fi are checked once, when you scan the attendance code. They are not tracked in the background.',
          buttonPositive: 'Continue',
          buttonNegative: 'Not now',
        },
      );
      return result === PermissionsAndroid.RESULTS.GRANTED
        ? 'granted'
        : 'denied';
    }
    if (Platform.OS === 'ios') {
      const result = await Geolocation.requestAuthorization('whenInUse');
      return result === 'granted'
        ? 'granted'
        : result === 'disabled'
        ? 'services_off'
        : result === 'denied' || result === 'restricted'
        ? 'denied'
        : 'unavailable';
    }
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

async function hasLocationPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    try {
      return await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
    } catch {
      return false;
    }
  }
  // On iOS the earlier authorization request is the source of truth; a
  // revoked permission surfaces as PERMISSION_DENIED from the fix below.
  return Platform.OS === 'ios';
}

function getPosition(): Promise<GeoPosition> {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      accuracy: { android: 'high', ios: 'best' },
      timeout: GPS_FIX_TIMEOUT_MS,
      maximumAge: GPS_MAXIMUM_AGE_MS,
      showLocationDialog: false,
      forceRequestLocation: false,
    });
  });
}

const LOCATION_SETTINGS_PROBE_TIMEOUT_MS = 1_500;

/**
 * Makes sure device location is switched on before the camera opens, so the
 * scan-time GPS fix can be read. On Android a location request that does not
 * accept a cached fix runs the system settings check, which shows the
 * built-in "Turn on location" dialog when location is off. Call only after
 * location permission is granted.
 *
 * `on` also covers a fix that times out: the timer starts only after the
 * settings check passed. `unknown` (no Play services, internal errors) does
 * not block scanning; the scan-time capture then decides.
 */
export function ensureLocationServicesOn(): Promise<LocationServices> {
  return new Promise(resolve => {
    try {
      Geolocation.getCurrentPosition(
        () => resolve('on'),
        error => {
          switch (error.code) {
            case 3: // TIMEOUT
              resolve('on');
              return;
            case 2: // POSITION_UNAVAILABLE: location is off
            case 5: // SETTINGS_NOT_SATISFIED: the student declined the dialog
              resolve('off');
              return;
            default:
              resolve('unknown');
          }
        },
        {
          enableHighAccuracy: true,
          accuracy: { android: 'high', ios: 'best' },
          timeout: LOCATION_SETTINGS_PROBE_TIMEOUT_MS,
          maximumAge: 0,
          showLocationDialog: true,
          forceRequestLocation: false,
        },
      );
    } catch {
      resolve('unknown');
    }
  });
}

/** Opens the device's location settings (Android) or the app's settings (iOS). */
export async function openLocationSettings(): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return;
    }
  } catch {
    // Fall through to the app settings page.
  }
  await Linking.openSettings();
}

function isGeoError(value: unknown): value is GeoError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof (value as { code: unknown }).code === 'number'
  );
}

export async function captureGps(): Promise<{
  gps: GpsEvidence | null;
  status: PresenceSignalStatus;
}> {
  if (!(await hasLocationPermission())) {
    return { gps: null, status: 'permission_denied' };
  }
  try {
    const position = await getPosition();
    // A fix from a mock-location provider is not presence evidence; sending
    // nothing lets the server route the record to review.
    if (position.mocked === true) {
      return { gps: null, status: 'mock_location' };
    }
    const { latitude, longitude, accuracy } = position.coords;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      return { gps: null, status: 'unavailable' };
    }
    return {
      gps: {
        latitude,
        longitude,
        accuracyM: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
      },
      status: 'captured',
    };
  } catch (error) {
    return {
      gps: null,
      status:
        isGeoError(error) && error.code === 1
          ? 'permission_denied'
          : 'unavailable',
    };
  }
}

function utf8Length(value: string): number {
  let length = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    length +=
      codePoint < 0x80
        ? 1
        : codePoint < 0x800
        ? 2
        : codePoint < 0x10000
        ? 3
        : 4;
  }
  return length;
}

/** Returns a usable SSID, or null when the platform withheld or mangled it. */
export function normalizeSsid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let ssid = value.trim();
  if (ssid.length >= 2 && ssid.startsWith('"') && ssid.endsWith('"')) {
    ssid = ssid.slice(1, -1);
  }
  if (
    !ssid ||
    ssid === '<unknown ssid>' ||
    utf8Length(ssid) > 32 ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001f\u007f]/.test(ssid)
  ) {
    return null;
  }
  return ssid;
}

export function normalizeBssid(value: unknown): string | null {
  if (typeof value !== 'string' || !BSSID.test(value)) return null;
  const bssid = value.toLowerCase();
  return PLACEHOLDER_BSSIDS.has(bssid) ? null : bssid;
}

export async function captureWifi(): Promise<{
  wifi: WifiEvidence | null;
  status: PresenceSignalStatus;
}> {
  try {
    configureNetInfo();
    const state = await NetInfo.fetch();
    if (state.type !== 'wifi' || state.isConnected !== true) {
      // Not on Wi-Fi is real evidence, not a missing signal.
      return {
        wifi: { connected: false, ssid: null, bssid: null },
        status: 'captured',
      };
    }
    const ssid = normalizeSsid(state.details?.ssid);
    const bssid = normalizeBssid(state.details?.bssid);
    return {
      wifi: { connected: true, ssid, bssid },
      // Android withholds both without precise location; iOS without the
      // Wi-Fi information entitlement. Either way the network is unidentified.
      status: ssid || bssid ? 'captured' : 'unavailable',
    };
  } catch {
    return { wifi: null, status: 'unavailable' };
  }
}

export async function capturePresenceEvidence(): Promise<PresenceEvidence> {
  const [gps, wifi] = await Promise.all([captureGps(), captureWifi()]);
  return {
    gps: gps.gps,
    wifi: wifi.wifi,
    gpsStatus: gps.status,
    wifiStatus: wifi.status,
  };
}
