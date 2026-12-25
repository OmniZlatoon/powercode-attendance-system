import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('session OpenAPI contract', () => {
  it('documents all session operations', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toHaveProperty('/sessions');
    expect(response.body.paths).toHaveProperty('/sessions/{id}/qr-token');
    expect(response.body.paths).toHaveProperty('/sessions/{id}/close');
    expect(response.body.paths).toHaveProperty('/sessions/{id}/attendance');
    expect(response.body.paths).toHaveProperty('/sessions/qr-signing-keys');
  });

  it('defines lecturer access for session creation, QR, and closure', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/sessions'].post['x-required-access']).toBe('LECTURER');
    expect(response.body.paths['/sessions/{id}/qr-token'].post['x-required-access']).toBe(
      'LECTURER',
    );
    expect(response.body.paths['/sessions/{id}/close'].patch['x-required-access']).toBe(
      'LECTURER',
    );
  });

  it('defines owner-or-admin roster access', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(
      response.body.paths['/sessions/{id}/attendance'].get['x-required-access'],
    ).toBe('LECTURER_OWNER_OR_ADMIN');
    expect(response.body.paths['/sessions/{id}/attendance'].get['x-contract-status']).toBe(
      'approved',
    );
    expect(
      response.body.paths['/sessions/{id}/attendance'].get.responses['200'].content[
        'application/json'
      ].schema,
    ).toEqual({ $ref: '#/components/schemas/AttendancePage' });
  });

  it('documents the implementation status of session operations', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/sessions'].post['x-implementation-status']).toBe(
      'implemented',
    );
    expect(
      response.body.paths['/sessions/{id}/qr-token'].post['x-implementation-status'],
    ).toBe('implemented');
    expect(
      response.body.paths['/sessions/{id}/close'].patch['x-implementation-status'],
    ).toBe('implemented');
    expect(
      response.body.paths['/sessions/{id}/attendance'].get['x-implementation-status'],
    ).toBe('planned');
  });

  it('includes required id path parameters', async () => {
    const response = await request(app).get('/api/openapi.json');
    const documentedPaths = [
      '/sessions/{id}/qr-token',
      '/sessions/{id}/close',
      '/sessions/{id}/attendance',
    ];

    for (const path of documentedPaths) {
      const operation =
        path.endsWith('/close')
          ? response.body.paths[path].patch
          : response.body.paths[path][path.endsWith('/attendance') ? 'get' : 'post'];

      expect(operation.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'id', in: 'path', required: true }),
        ]),
      );
    }
  });
});
