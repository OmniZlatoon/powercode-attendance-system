import { describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from '../src/config/allowed-origins';
import { parseRateLimitConfig } from '../src/config/rate-limits';

describe('parseAllowedOrigins', () => {
  it('uses the development origin when no setting is provided', () => {
    expect(parseAllowedOrigins(undefined)).toEqual(['http://localhost:5173']);
  });

  describe('parseRateLimitConfig', () => {
    it('uses the documented API and authentication defaults', () => {
      expect(parseRateLimitConfig({})).toEqual({
        windowMs: 900_000,
        apiLimit: 1200,
        authLimit: 120,
      });
    });

    it('accepts positive per-IP limit overrides', () => {
      expect(
        parseRateLimitConfig({
          API_RATE_LIMIT_MAX: '2400',
          AUTH_RATE_LIMIT_MAX: '60',
        }),
      ).toMatchObject({ apiLimit: 2400, authLimit: 60 });
    });

    it.each(['0', '-1', '1.5', 'Infinity', '1000001'])(
      'rejects invalid rate limits: %s',
      (value) => {
        expect(() =>
          parseRateLimitConfig({
            API_RATE_LIMIT_MAX: value,
          }),
        ).toThrow('API_RATE_LIMIT_MAX');
      },
    );
  });

  it('parses and normalizes a comma-separated exact origin allowlist', () => {
    expect(
      parseAllowedOrigins(
        'http://localhost:5173, https://mobile.example.test/, https://mobile.example.test',
      ),
    ).toEqual(['http://localhost:5173', 'https://mobile.example.test']);
  });

  it.each([
    '',
    'https://example.test/path',
    'https://user:password@example.test',
    '*',
    'file://example.test',
  ])('rejects invalid origin configuration: %s', (value) => {
    expect(() => parseAllowedOrigins(value)).toThrow('ALLOWED_ORIGINS');
  });
});
