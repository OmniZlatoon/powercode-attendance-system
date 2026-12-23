import { rateLimit } from 'express-rate-limit';
import type { Request } from 'express';
import type { RateLimitConfig } from '../config/rate-limits';

function createLimiter(
  windowMs: number,
  limit: number,
  skip?: (request: Request) => boolean,
) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip,
    handler: (_request, response) => {
      response.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please try again later.',
        },
      });
    },
  });
}

export function createRateLimiters(config: RateLimitConfig) {
  return {
    api: createLimiter(config.windowMs, config.apiLimit, (request) =>
        request.path === '/health' || request.path.startsWith('/health/'),
    ),
    auth: createLimiter(config.windowMs, config.authLimit),
  };
}
