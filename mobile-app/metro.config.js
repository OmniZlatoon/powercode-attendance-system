const fs = require('fs');
const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const { detectNgrokOrigin } = require('./scripts/ngrok-origin');

// Reads an optional MOBILE_API_ORIGIN override from mobile-app/.env.
function originFromDotenv() {
  try {
    const content = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const match = content.match(/^\s*MOBILE_API_ORIGIN\s*=\s*(.*?)\s*$/m);
    return match ? match[1].replace(/^(['"])(.*)\1$/, '$2').trim() : '';
  } catch {
    return '';
  }
}

/**
 * Sets MOBILE_API_ORIGIN for the bundle. An explicit value in the shell or in
 * .env wins; otherwise the running ngrok tunnel is detected, so no URL is
 * hardcoded. react-native-dotenv inlines process.env values over .env.
 */
async function resolveApiOrigin() {
  const explicit = process.env.MOBILE_API_ORIGIN?.trim() || originFromDotenv();
  if (explicit) {
    process.env.MOBILE_API_ORIGIN = explicit;
    console.log(`[api] Using MOBILE_API_ORIGIN override: ${explicit}`);
    return explicit;
  }

  const detected = await detectNgrokOrigin();
  if (detected) {
    process.env.MOBILE_API_ORIGIN = detected;
    console.log(`[api] Using ngrok tunnel: ${detected}`);
    return detected;
  }

  console.warn(
    '[api] No ngrok tunnel found. Run `ngrok http 4000`, then restart Metro ' +
      'with `npm start -- --reset-cache`.',
  );
  return '';
}

module.exports = (async () => {
  const apiOrigin = await resolveApiOrigin();

  /**
   * Metro configuration
   * https://reactnative.dev/docs/metro
   *
   * @type {import('@react-native/metro-config').MetroConfig}
   */
  const config = {
    // A new tunnel address must invalidate cached transforms that inlined it.
    cacheVersion: `api-origin:${apiOrigin}`,
  };

  return mergeConfig(getDefaultConfig(__dirname), config);
})();
