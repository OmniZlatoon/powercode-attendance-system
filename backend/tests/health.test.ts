import request from 'supertest';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';

const app = createApp();

afterAll(async () => {
  await pool.end();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('health endpoint', () => {
  it('returns a successful liveness response without requiring PostgreSQL', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', service: 'backend' });
  });

  it('returns 404 for an unknown API route', async () => {
    const response = await request(app).get('/api/unknown');

    expect(response.status).toBe(404);
  });

  it('allows only exact origins from the configured CORS list', async () => {
    vi.stubEnv(
      'ALLOWED_ORIGINS',
      'http://localhost:5173,https://mobile.example.test',
    );
    const configuredApp = createApp();
    const allowed = await request(configuredApp)
      .get('/api/health')
      .set('Origin', 'https://mobile.example.test');
    const denied = await request(configuredApp)
      .get('/api/health')
      .set('Origin', 'https://unexpected.example.test');

    expect(allowed.headers['access-control-allow-origin']).toBe(
      'https://mobile.example.test',
    );
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('serves one OpenAPI document containing each service contract', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toMatchObject({
      '/auth/student/register': {
        post: { 'x-implementation-status': 'implemented' },
      },
      '/departments': { get: { operationId: 'listDepartments' } },
      '/biometric/devices': { post: { 'x-implementation-status': 'implemented' } },
      '/sessions/qr-signing-keys': {
        get: { 'x-implementation-status': 'implemented' },
      },
      '/sessions': { post: { 'x-implementation-status': 'implemented' } },
      '/attendance/challenges': { post: { 'x-implementation-status': 'implemented' } },
      '/attendance/verify': { post: { 'x-implementation-status': 'partial' } },
      '/attendance/history': { get: { 'x-implementation-status': 'implemented' } },
      '/audit': { get: { 'x-implementation-status': 'planned' } },
    });
    expect(response.body.paths['/departments'].post).toMatchObject({
      operationId: 'createDepartment',
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
    expect(response.body.paths['/sessions/{id}/close'].patch).toMatchObject({
      'x-required-access': 'LECTURER',
      parameters: [{ name: 'id', in: 'path', required: true }],
    });

    const documentedPaths = response.body.paths as Record<
      string,
      Record<string, { parameters?: Array<{ name: string }> }>
    >;
    for (const [path, pathItem] of Object.entries(documentedPaths)) {
      const placeholders = [...path.matchAll(/\{([^}]+)\}/g)].map(
        match => match[1],
      );
      for (const operation of Object.values(pathItem)) {
        const parameters = operation.parameters?.map(({ name }) => name) ?? [];
        expect(parameters).toEqual(expect.arrayContaining(placeholders));
      }
    }
  });

  it('serves Swagger UI without an external validator or persisted bearer token', async () => {
    const response = await request(app).get('/api/docs/');
    const initialization = await request(app).get(
      '/api/docs/swagger-ui-init.js',
    );

    expect(response.status).toBe(200);
    expect(response.text).toContain('Swagger UI');
    expect(response.text).not.toContain('validator.swagger.io');
    expect(initialization.status).toBe(200);
    expect(initialization.text).not.toContain('validator.swagger.io');
    expect(initialization.text).toMatch(/"validatorUrl":\s*null/);
    expect(initialization.text).toMatch(/"persistAuthorization":\s*false/);
  });

  it('returns an explicit 501 response for routes that are not implemented', async () => {
    const response = await request(app).patch('/api/attendance/123/review');

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('returns a safe client error for malformed JSON', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/attendance/verify')
      .set('content-type', 'application/json')
      .send('{"private":"value"');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(log.mock.calls)).not.toContain('private');
  });

  it('does not expose Swagger UI in production unless explicitly enabled', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SWAGGER_ENABLED', 'false');

    const response = await request(createApp()).get('/api/openapi.json');

    expect(response.status).toBe(404);
  });
});
