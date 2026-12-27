import { describe, expect, it, vi } from 'vitest';
import { parseTrustedProxyCidrs } from '../../../config/trusted-proxies';
import {
  getCampusCidrs,
  isCidrSyntaxValid,
  isValidBssid,
  isValidSsid,
  loadCampusWifiBaseline,
  warnIfLegacyBaselineConfigured,
} from '../models/campus-baseline';

describe('campus network validators', () => {
  it('accepts unicast access-point addresses only', () => {
    expect(isValidBssid('02:11:22:33:44:AA')).toBe(true);
    expect(isValidBssid('01:00:5e:00:00:01')).toBe(false); // multicast
    expect(isValidBssid('00:00:00:00:00:00')).toBe(false);
    expect(isValidBssid('ff:ff:ff:ff:ff:ff')).toBe(false);
    expect(isValidBssid('02-11-22-33-44-55')).toBe(false);
  });

  it('refuses a range that would cover every address', () => {
    expect(isCidrSyntaxValid('192.0.2.0/24')).toBe(true);
    expect(isCidrSyntaxValid('2001:db8::/32')).toBe(true);
    expect(isCidrSyntaxValid('0.0.0.0/0')).toBe(false);
    expect(isCidrSyntaxValid('192.0.2.0/33')).toBe(false);
    expect(isCidrSyntaxValid('192.0.2.0')).toBe(false);
  });

  it('limits SSIDs to 32 bytes without control characters', () => {
    expect(isValidSsid('Test Campus')).toBe(true);
    expect(isValidSsid('')).toBe(false);
    expect(isValidSsid('x'.repeat(33))).toBe(false);
    expect(isValidSsid('bad\nname')).toBe(false);
  });

  it('does not trust an unrestricted or malformed reverse-proxy range', () => {
    expect(parseTrustedProxyCidrs('127.0.0.1/32, ::1/128')).toEqual([
      '127.0.0.1/32',
      '::1/128',
    ]);
    expect(() => parseTrustedProxyCidrs('0.0.0.0/0')).toThrow();
    expect(() => parseTrustedProxyCidrs('not-an-ip/24')).toThrow();
  });
});

describe('campus network loading', () => {
  const rows = [
    { ssid: 'Test Campus', bssids: ['02:11:22:33:44:AA'], cidrs: ['192.0.2.0/24'] },
    { ssid: 'Test Campus', bssids: ['02:11:22:33:44:BB'], cidrs: ['192.0.2.0/24', '198.51.100.0/24'] },
  ];

  it('loads every active network when no hall is given', async () => {
    const query = vi.fn().mockResolvedValue({ rows });
    const baseline = await loadCampusWifiBaseline({ query } as never);

    expect(query.mock.calls[0][0]).toContain('is_active = TRUE');
    expect(query.mock.calls[0][0]).not.toContain('lecture_hall_networks');
    expect(query.mock.calls[0][1]).toEqual([]);
    expect(baseline.networks[0].bssids).toEqual(['02:11:22:33:44:aa']);
    expect(getCampusCidrs(baseline)).toEqual(['192.0.2.0/24', '198.51.100.0/24']);
  });

  it('loads only the active networks linked to a hall', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const baseline = await loadCampusWifiBaseline({ query } as never, '7');

    expect(query.mock.calls[0][0]).toContain('campus.lecture_hall_networks');
    expect(query.mock.calls[0][0]).toContain('config.is_active = TRUE');
    expect(query.mock.calls[0][1]).toEqual(['7']);
    expect(baseline).toEqual({ networks: [] });
  });

  it('warns that the old environment variable is ignored', () => {
    const log = vi.fn();
    warnIfLegacyBaselineConfigured({ CAMPUS_WIFI_BASELINE_JSON: '{"networks":[]}' }, log);
    warnIfLegacyBaselineConfigured({}, log);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain('/api/wifi-configs');
  });
});
