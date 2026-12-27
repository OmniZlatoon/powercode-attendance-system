/* global AbortSignal */
/**
 * Finds the public HTTPS address of the ngrok tunnel running on this machine,
 * using the ngrok agent's local API (http://127.0.0.1:4040/api/tunnels).
 * Used by metro.config.js so the app never needs a hardcoded tunnel URL.
 */

// Domains ngrok issues for tunnels; any subdomain of these is accepted.
const NGROK_DOMAIN_SUFFIXES = [
  'ngrok-free.app',
  'ngrok-free.dev',
  'ngrok.app',
  'ngrok.dev',
  'ngrok.io',
];

function isNgrokHostname(hostname) {
  const host = String(hostname).toLowerCase();
  return NGROK_DOMAIN_SUFFIXES.some(
    suffix => host.endsWith(`.${suffix}`) && host.length > suffix.length + 1,
  );
}

function httpsNgrokOrigin(publicUrl) {
  try {
    const url = new URL(publicUrl);
    return url.protocol === 'https:' && isNgrokHostname(url.hostname)
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

function forwardsToPort(tunnel, port) {
  const addr = String(tunnel?.config?.addr ?? '');
  return addr === port || addr.endsWith(`:${port}`);
}

async function detectNgrokOrigin({
  apiUrl = process.env.NGROK_API_URL || 'http://127.0.0.1:4040',
  backendPort = process.env.NGROK_BACKEND_PORT || '4000',
  timeoutMs = 2000,
} = {}) {
  let body;
  try {
    const response = await fetch(`${apiUrl.replace(/\/+$/, '')}/api/tunnels`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return null;
    }
    body = await response.json();
  } catch {
    return null;
  }

  const tunnels = Array.isArray(body?.tunnels) ? body.tunnels : [];
  const candidates = tunnels.filter(tunnel =>
    httpsNgrokOrigin(tunnel?.public_url),
  );
  const preferred =
    candidates.find(tunnel => forwardsToPort(tunnel, backendPort)) ??
    candidates[0];
  return preferred ? httpsNgrokOrigin(preferred.public_url) : null;
}

module.exports = { NGROK_DOMAIN_SUFFIXES, detectNgrokOrigin, isNgrokHostname };
