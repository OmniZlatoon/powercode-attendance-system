import { MOBILE_API_ORIGIN } from '@env';

/** Domains ngrok issues for tunnels; any subdomain of these is an ngrok host. */
export const NGROK_DOMAIN_SUFFIXES = [
  'ngrok-free.app',
  'ngrok-free.dev',
  'ngrok.app',
  'ngrok.dev',
  'ngrok.io',
] as const;

export function isNgrokHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return NGROK_DOMAIN_SUFFIXES.some(
    suffix => host.endsWith(`.${suffix}`) && host.length > suffix.length + 1,
  );
}

/**
 * The API origin inlined at bundle time. metro.config.js detects the running
 * ngrok tunnel and supplies it, so no tunnel URL is stored in the app or .env.
 */
export function getApiOrigin(): string | undefined {
  return MOBILE_API_ORIGIN?.trim() || undefined;
}
