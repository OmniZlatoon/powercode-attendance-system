import { getApiOrigin, isNgrokHostname } from './api-origin';

describe('API origin', () => {
  it('uses the origin inlined at bundle time', () => {
    expect(getApiOrigin()).toBe('https://api.example.test');
  });

  it('recognizes any subdomain of the ngrok tunnel domains', () => {
    for (const host of [
      'cb9c-129-0-79-168.ngrok-free.app',
      'another-tunnel.ngrok-free.dev',
      'team.ngrok.app',
      'team.ngrok.dev',
      'legacy.ngrok.io',
    ]) {
      expect(isNgrokHostname(host)).toBe(true);
    }
    for (const host of [
      'ngrok-free.app',
      'ngrok-free.app.evil.test',
      'evilngrok.io',
      'example.test',
    ]) {
      expect(isNgrokHostname(host)).toBe(false);
    }
  });
});
