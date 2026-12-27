import { describe, expect, it } from 'vitest';
import {
  combinePresenceSignals,
  evaluateGpsPresence,
  evaluateWifiPresence,
  parseGpsFix,
} from '../models/presence-evaluator';
import { parseCampusWifiBaseline } from '../models/campus-baseline';

const baseline = parseCampusWifiBaseline(
  JSON.stringify({
    networks: [
      {
        ssid: 'Test Campus',
        bssids: ['02:11:22:33:44:55'],
        cidrs: ['192.0.2.0/24'],
      },
    ],
  }),
);

if (!baseline) throw new Error('Test baseline did not parse.');

const geofence = { latitude: 0, longitude: 0, radiusM: 30 };

describe('presence evaluator', () => {
  it('verifies a GPS fix only when its accuracy circle is fully inside the fence', () => {
    expect(
      evaluateGpsPresence(
        { latitude: 0, longitude: 0, accuracyM: 5 },
        geofence,
      ),
    ).toBe('VERIFIED');
  });

  it('returns review for a boundary-overlapping or missing-accuracy GPS fix', () => {
    expect(
      evaluateGpsPresence(
        { latitude: 0.00027, longitude: 0, accuracyM: 2 },
        geofence,
      ),
    ).toBe('REVIEW_REQUIRED');
    expect(
      evaluateGpsPresence(
        { latitude: 0, longitude: 0, accuracyM: null },
        geofence,
      ),
    ).toBe('REVIEW_REQUIRED');
    expect(
      evaluateGpsPresence(
        parseGpsFix({ latitude: 0, longitude: 0 }),
        geofence,
      ),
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

  it('rejects a GPS fix that is clearly outside the accuracy-adjusted fence', () => {
    expect(
      evaluateGpsPresence(
        { latitude: 0.001, longitude: 0, accuracyM: 5 },
        geofence,
      ),
    ).toBe('REJECTED');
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
