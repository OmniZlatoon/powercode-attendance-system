import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/pool', () => ({
  pool: { connect: vi.fn(), query: vi.fn() },
}));

import { createApp } from '../src/app';
import { pool } from '../src/db/pool';

const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  vi.stubEnv('API_RATE_LIMIT_MAX', '2');
  vi.stubEnv('AUTH_RATE_LIMIT_MAX', '2');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('TRUSTED_PROXY_CIDRS', '');
  vi.stubEnv('TRUST_PROXY', 'false');
  queryMock.mockReset();
  queryMock.mockResolvedValue({ rows: [] } as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('API rate limiting', () => {
  it('limits API requests by the server-observed client IP and returns standard headers', async () => {
    const app = createApp();
    await request(app).get('/api/departments').expect(200);
    await request(app)
      .get('/api/departments')
      .set('x-forwarded-for', '198.51.100.10')
      .expect(200);

    const limited = await request(app).get('/api/departments').expect(429);

    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(limited.headers).toHaveProperty('ratelimit');
    expect(limited.headers).toHaveProperty('ratelimit-policy');
    expect(limited.headers).toHaveProperty('retry-after');
    expect(limited.headers).not.toHaveProperty('x-ratelimit-limit');
  });

  it('applies the tighter limit to public authentication endpoints', async () => {
    const app = createApp();
    await request(app).post('/api/auth/login').send({}).expect(400);
    await request(app).post('/api/auth/student/login').send({}).expect(400);

    const limited = await request(app)
      .post('/api/auth/student/register')
      .send({})
      .expect(429);

    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not rate-limit liveness or database readiness probes', async () => {
    const app = createApp();

    for (let index = 0; index < 4; index += 1) {
      await request(app).get('/api/health').expect(200);
      await request(app).get('/api/health/ready').expect(200);
    }

    await request(app).get('/api/departments').expect(200);
    await request(app).get('/api/departments').expect(200);
    await request(app).get('/api/departments').expect(429);
    expect(queryMock).toHaveBeenCalledTimes(6);
  });
});

describe('production transport security headers', () => {
  it('sets the production HSTS policy while leaving TLS termination to the edge proxy', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SWAGGER_ENABLED', 'false');
    const response = await request(createApp()).get('/api/health').expect(200);

    expect(response.headers['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains; preload',
    );
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers).not.toHaveProperty('location');
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });

  it('does not emit HSTS in development', async () => {
    const response = await request(createApp()).get('/api/health').expect(200);

    expect(response.headers).not.toHaveProperty('strict-transport-security');
  });
});
