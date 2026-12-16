import { describe, expect, it } from 'vitest';
import { parseTrustedProxyCidrs } from '../../../config/trusted-proxies';
import {
  CampusBaselineConfigurationError,
  parseCampusWifiBaseline,
} from '../models/campus-baseline';

const validBaseline = JSON.stringify({
  networks: [
    {
      ssid: 'Test Campus',
      bssids: ['02:11:22:33:44:55'],
      cidrs: ['192.0.2.0/24'],
    },
  ],
});

describe('campus baseline configuration', () => {
  it('accepts a structurally valid runtime baseline and normalizes BSSIDs', () => {
    expect(
      parseCampusWifiBaseline(
        validBaseline.replace('02:11:22:33:44:55', '02:11:22:33:44:AA'),
      ),
    ).toEqual({
      networks: [
        {
          ssid: 'Test Campus',
          bssids: ['02:11:22:33:44:aa'],
          cidrs: ['192.0.2.0/24'],
        },
      ],
    });
  });

  it('rejects malformed configuration instead of treating it as an empty baseline', () => {
    expect(() => parseCampusWifiBaseline('{')).toThrow(
      CampusBaselineConfigurationError,
    );
    expect(() =>
      parseCampusWifiBaseline(
        validBaseline.replace('192.0.2.0/24', '0.0.0.0/0'),
      ),
    ).toThrow(CampusBaselineConfigurationError);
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
