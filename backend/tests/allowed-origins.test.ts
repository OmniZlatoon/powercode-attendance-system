import { describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from '../src/config/allowed-origins';

describe('parseAllowedOrigins', () => {
  it('uses the development origin when no setting is provided', () => {
    expect(parseAllowedOrigins(undefined)).toEqual(['http://localhost:5173']);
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
