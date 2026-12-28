import { PermissionsAndroid, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import Geolocation from 'react-native-geolocation-service';
import {
  captureGps,
  captureWifi,
  ensureLocationServicesOn,
  normalizeBssid,
  normalizeSsid,
  requestLocationPermission,
} from './presence-capture';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { configure: jest.fn(), fetch: jest.fn() },
}));
jest.mock('react-native-geolocation-service', () => ({
  __esModule: true,
  default: { getCurrentPosition: jest.fn(), requestAuthorization: jest.fn() },
}));

const fetchNetInfo = jest.mocked(NetInfo.fetch);
const getCurrentPosition = jest.mocked(Geolocation.getCurrentPosition);
const requestAuthorization = jest.mocked(Geolocation.requestAuthorization);

function position(overrides: Record<string, unknown> = {}) {
  return {
    coords: {
      latitude: 4.1558,
      longitude: 9.2312,
      accuracy: 6,
      altitude: null,
      heading: null,
      speed: null,
    },
    timestamp: 0,
    ...overrides,
  };
}

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: 'android',
  });
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
});

describe('location permission', () => {
  it('requests precise location on Android with a scan-time rationale', async () => {
    const request = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    await expect(requestLocationPermission()).resolves.toBe('granted');
    expect(request).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      expect.objectContaining({
        message: expect.stringContaining('not tracked in the background'),
      }),
    );
  });

  it('reports denial on Android', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
    await expect(requestLocationPermission()).resolves.toBe('denied');
  });

  it('uses when-in-use authorization on iOS', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    requestAuthorization.mockResolvedValueOnce('restricted');
    await expect(requestLocationPermission()).resolves.toBe('denied');
    expect(requestAuthorization).toHaveBeenCalledWith('whenInUse');
  });
});

describe('location services check', () => {
  it('reports iOS Location Services switched off', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    requestAuthorization.mockResolvedValueOnce('disabled');
    await expect(requestLocationPermission()).resolves.toBe('services_off');
  });

  it('runs a fresh settings check that may show the system dialog', async () => {
    getCurrentPosition.mockImplementationOnce(success =>
      success(position() as never),
    );
    await expect(ensureLocationServicesOn()).resolves.toBe('on');
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({
      maximumAge: 0,
      showLocationDialog: true,
    });
  });

  it.each([
    [3, 'on'],
    [2, 'off'],
    [5, 'off'],
    [4, 'unknown'],
    [-1, 'unknown'],
    [1, 'unknown'],
  ])('maps error code %i to %s', async (code, expected) => {
    getCurrentPosition.mockImplementationOnce((_success, failure) =>
      failure?.({ code, message: 'x' } as never),
    );
    await expect(ensureLocationServicesOn()).resolves.toBe(expected);
  });
});

describe('GPS capture', () => {
  it('returns only latitude, longitude, and accuracy', async () => {
    getCurrentPosition.mockImplementationOnce(success =>
      success(position() as never),
    );
    await expect(captureGps()).resolves.toEqual({
      gps: { latitude: 4.1558, longitude: 9.2312, accuracyM: 6 },
      status: 'captured',
    });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
      timeout: 5000,
    });
  });

  it('does not prompt or read location without permission', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    await expect(captureGps()).resolves.toEqual({
      gps: null,
      status: 'permission_denied',
    });
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('discards a fix from a mock-location provider', async () => {
    getCurrentPosition.mockImplementationOnce(success =>
      success(position({ mocked: true }) as never),
    );
    await expect(captureGps()).resolves.toEqual({
      gps: null,
      status: 'mock_location',
    });
  });

  it('reports a timeout as unavailable', async () => {
    getCurrentPosition.mockImplementationOnce((_success, failure) =>
      failure?.({ code: 3, message: 'timeout' } as never),
    );
    await expect(captureGps()).resolves.toEqual({
      gps: null,
      status: 'unavailable',
    });
  });
});

describe('Wi-Fi capture', () => {
  it('reports the connected SSID and BSSID', async () => {
    fetchNetInfo.mockResolvedValueOnce({
      type: 'wifi',
      isConnected: true,
      details: { ssid: '"Test Campus"', bssid: '02:11:22:33:44:AA' },
    } as never);
    await expect(captureWifi()).resolves.toEqual({
      wifi: {
        connected: true,
        ssid: 'Test Campus',
        bssid: '02:11:22:33:44:aa',
      },
      status: 'captured',
    });
    expect(NetInfo.configure).toHaveBeenCalledWith({
      shouldFetchWiFiSSID: true,
    });
  });

  it('reports cellular as not connected to Wi-Fi', async () => {
    fetchNetInfo.mockResolvedValueOnce({
      type: 'cellular',
      isConnected: true,
    } as never);
    await expect(captureWifi()).resolves.toEqual({
      wifi: { connected: false, ssid: null, bssid: null },
      status: 'captured',
    });
  });

  it('marks withheld identifiers as unavailable', async () => {
    fetchNetInfo.mockResolvedValueOnce({
      type: 'wifi',
      isConnected: true,
      details: { ssid: '<unknown ssid>', bssid: '02:00:00:00:00:00' },
    } as never);
    await expect(captureWifi()).resolves.toEqual({
      wifi: { connected: true, ssid: null, bssid: null },
      status: 'unavailable',
    });
  });

  it('returns null evidence when NetInfo fails', async () => {
    fetchNetInfo.mockRejectedValueOnce(new Error('boom'));
    await expect(captureWifi()).resolves.toEqual({
      wifi: null,
      status: 'unavailable',
    });
  });

  it('normalizes identifiers to the server contract', () => {
    expect(normalizeSsid('x'.repeat(33))).toBeNull();
    expect(normalizeSsid('é'.repeat(17))).toBeNull();
    expect(normalizeSsid('bad\u0007name')).toBeNull();
    expect(normalizeSsid('  Campus  ')).toBe('Campus');
    expect(normalizeBssid('not-a-mac')).toBeNull();
    expect(normalizeBssid('AA:BB:CC:DD:EE:FF')).toBe('aa:bb:cc:dd:ee:ff');
  });
});
