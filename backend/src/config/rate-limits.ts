const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_API_LIMIT = 1200;
const DEFAULT_AUTH_LIMIT = 120;
const MAX_RATE_LIMIT = 1_000_000;

export interface RateLimitConfig {
  windowMs: number;
  apiLimit: number;
  authLimit: number;
}

interface RateLimitEnvironment {
  API_RATE_LIMIT_MAX?: string;
  AUTH_RATE_LIMIT_MAX?: string;
}

function parseLimit(value: string | undefined, name: string, fallback: number): number {
  if (value === undefined) return fallback;

  const parsed = Number(value);
  if (
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(parsed) ||
    parsed > MAX_RATE_LIMIT
  ) {
    throw new Error(`${name} must be a positive integer no greater than ${MAX_RATE_LIMIT}.`);
  }
  return parsed;
}

export function parseRateLimitConfig(
  env: RateLimitEnvironment = process.env,
): RateLimitConfig {
  return {
    windowMs: RATE_LIMIT_WINDOW_MS,
    apiLimit: parseLimit(env.API_RATE_LIMIT_MAX, 'API_RATE_LIMIT_MAX', DEFAULT_API_LIMIT),
    authLimit: parseLimit(env.AUTH_RATE_LIMIT_MAX, 'AUTH_RATE_LIMIT_MAX', DEFAULT_AUTH_LIMIT),
  };
}
