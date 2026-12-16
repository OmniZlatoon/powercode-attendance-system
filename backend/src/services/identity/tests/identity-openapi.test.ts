import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('identity OpenAPI contract', () => {
  it('documents staff login as implemented', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/auth/login'].post).toMatchObject({
      operationId: 'loginStaff',
      'x-required-access': 'PUBLIC',
      'x-implementation-status': 'implemented',
    });
  });

  it('documents staff creation as implemented with role matrix access', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/staff'].post).toMatchObject({
      operationId: 'createStaff',
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'implemented',
    });
  });

  it('documents student registration and login as implemented', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/auth/student/register'].post['x-implementation-status']).toBe(
      'implemented',
    );
    expect(response.body.paths['/auth/student/login'].post['x-implementation-status']).toBe(
      'implemented',
    );
  });

  it('documents staff listing and role updates', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/staff'].get['x-required-access']).toBe('SUPER_ADMIN');
    expect(response.body.paths['/staff/{staff_id}/role'].patch['x-required-access']).toBe(
      'SUPER_ADMIN',
    );
  });

  it('does not document a deprecated staff login route', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths).not.toHaveProperty('/auth/staff/login');
  });
});
