import { describe, expect, it } from 'vitest';
import {
  combinePresenceSignals,
  evaluateGpsPresence,
  evaluateWifiPresence,
  haversineDistanceMeters,
  parseGpsFix,
} from '../models/presence-evaluator';
import type { CampusWifiBaseline } from '../models/campus-baseline';

const baseline: CampusWifiBaseline = {
  networks: [
    {
      ssid: 'Test Campus',
      bssids: ['02:11:22:33:44:55'],
      cidrs: ['192.0.2.0/24'],
    },
  ],
};

// A 13 m hall at the equator; one metre of latitude is 1 / 111194.93 degrees.
const METRE = 1 / 111_194.93;
const geofence = { latitude: 0, longitude: 0, radiusM: 13 };

describe('presence evaluator', () => {
  it('measures Haversine distance in metres', () => {
    expect(haversineDistanceMeters(0, 0, 13 * METRE, 0)).toBeCloseTo(13, 3);
    expect(haversineDistanceMeters(4.1534, 9.2423, 4.1534, 9.2423)).toBe(0);
  });

  it('verifies a fix within the radius by distance alone, whatever its accuracy', () => {
    expect(evaluateGpsPresence({ latitude: 0, longitude: 0, accuracyM: 5 }, geofence)).toBe(
      'VERIFIED',
    );
    expect(
      evaluateGpsPresence({ latitude: 12.9 * METRE, longitude: 0, accuracyM: 80 }, geofence),
    ).toBe('VERIFIED');
    expect(
      evaluateGpsPresence({ latitude: 0, longitude: 10 * METRE, accuracyM: null }, geofence),
    ).toBe('VERIFIED');
    expect(
      evaluateGpsPresence(parseGpsFix({ latitude: 0, longitude: 0 }), geofence),
    ).toBe('VERIFIED');
  });

  it('treats a fix exactly on the boundary as inside', () => {
    const onBoundary = { latitude: 0, longitude: 0, radiusM: 13 };
    const fix = { latitude: 12.999 * METRE, longitude: 0, accuracyM: 3 };
    expect(evaluateGpsPresence(fix, onBoundary)).toBe('VERIFIED');
  });

  it('rejects a fix beyond the radius, even when its accuracy circle overlaps', () => {
    expect(
      evaluateGpsPresence({ latitude: 13.1 * METRE, longitude: 0, accuracyM: 50 }, geofence),
    ).toBe('REJECTED');
    expect(
      evaluateGpsPresence({ latitude: 4.1534, longitude: 9.2423, accuracyM: 28 }, geofence),
    ).toBe('REJECTED');
  });

  it('sends a missing fix or an invalid geofence to review', () => {
    expect(evaluateGpsPresence(null, geofence)).toBe('REVIEW_REQUIRED');
    expect(
      evaluateGpsPresence({ latitude: 0, longitude: 0, accuracyM: 1 }, { ...geofence, radiusM: 9 }),
    ).toBe('REVIEW_REQUIRED');
    expect(
      evaluateGpsPresence({ latitude: 0, longitude: 0, accuracyM: 1 }, { ...geofence, radiusM: 51 }),
    ).toBe('REVIEW_REQUIRED');
    expect(
      evaluateGpsPresence({ latitude: 0, longitude: 0, accuracyM: 1 }, { ...geofence, radiusM: 12.5 }),
    ).toBe('REVIEW_REQUIRED');
  });

  it('rejects malformed GPS coordinates and accuracy values', () => {
    expect(() => parseGpsFix({ latitude: 91, longitude: 0, accuracyM: 2 })).toThrow(
      'The GPS fix is invalid.',
    );
    expect(() => parseGpsFix({ latitude: 0, longitude: 0, accuracyM: -1 })).toThrow(
      'The GPS fix is invalid.',
    );
  });

  it('requires server-observed campus IP even when client Wi-Fi claims match', () => {
    expect(
      evaluateWifiPresence({
        serverIpInCampus: false,
        observedSsid: 'Test Campus',
        observedBssid: '02:11:22:33:44:55',
        baseline,
      }),
    ).toBe('REVIEW_REQUIRED');
  });

  it('treats client Wi-Fi metadata as corroboration and omits it from the decision', () => {
    const wifi = evaluateWifiPresence({
      serverIpInCampus: true,
      observedSsid: 'Test Campus',
      observedBssid: '02:11:22:33:44:55',
      baseline,
    });
    expect(wifi).toBe('VERIFIED');
    expect(combinePresenceSignals('VERIFIED', wifi)).toEqual({
      status: 'PRESENT',
      gps_verified: true,
      wifi_verified: true,
    });
    expect(JSON.stringify(combinePresenceSignals('VERIFIED', wifi))).not.toContain(
      'Test Campus',
    );
  });

  it('rejects Wi-Fi only when off-campus evidence is conclusive', () => {
    expect(
      evaluateWifiPresence({ serverIpInCampus: false, connected: false, baseline }),
    ).toBe('REJECTED');
    expect(
      evaluateWifiPresence({
        serverIpInCampus: false,
        connected: true,
        observedSsid: 'Home Network',
        observedBssid: '02:aa:bb:cc:dd:ee',
        baseline,
      }),
    ).toBe('REJECTED');
    expect(evaluateWifiPresence({ serverIpInCampus: false, baseline })).toBe('REVIEW_REQUIRED');
    expect(
      evaluateWifiPresence({
        serverIpInCampus: true,
        connected: false,
        baseline,
      }),
    ).toBe('REVIEW_REQUIRED');
  });

  it('cannot verify Wi-Fi when the hall has no approved network', () => {
    expect(
      evaluateWifiPresence({
        serverIpInCampus: false,
        connected: false,
        baseline: { networks: [] },
      }),
    ).toBe('REVIEW_REQUIRED');
  });

  it('matches access points across networks that share an SSID', () => {
    const shared: CampusWifiBaseline = {
      networks: [
        { ssid: 'Test Campus', bssids: ['02:11:22:33:44:55'], cidrs: ['192.0.2.0/24'] },
        { ssid: 'Test Campus', bssids: ['02:11:22:33:44:66'], cidrs: ['198.51.100.0/24'] },
      ],
    };
    expect(
      evaluateWifiPresence({
        serverIpInCampus: true,
        observedSsid: 'Test Campus',
        observedBssid: '02:11:22:33:44:66',
        baseline: shared,
      }),
    ).toBe('VERIFIED');
  });

  it('applies the FR-20 verdict to every signal combination', () => {
    const cases = [
      ['VERIFIED', 'VERIFIED', 'PRESENT'],
      ['REJECTED', 'REJECTED', 'REJECTED'],
      ['VERIFIED', 'REJECTED', 'REVIEW_REQUIRED'],
      ['REJECTED', 'VERIFIED', 'REVIEW_REQUIRED'],
      ['VERIFIED', 'REVIEW_REQUIRED', 'REVIEW_REQUIRED'],
      ['REVIEW_REQUIRED', 'REJECTED', 'REVIEW_REQUIRED'],
      ['REVIEW_REQUIRED', 'REVIEW_REQUIRED', 'REVIEW_REQUIRED'],
    ] as const;
    for (const [gps, wifi, status] of cases) {
      expect(combinePresenceSignals(gps, wifi).status).toBe(status);
    }
    expect(combinePresenceSignals('REJECTED', 'REVIEW_REQUIRED')).toEqual({
      status: 'REVIEW_REQUIRED',
      gps_verified: false,
      wifi_verified: null,
    });
  });
});
