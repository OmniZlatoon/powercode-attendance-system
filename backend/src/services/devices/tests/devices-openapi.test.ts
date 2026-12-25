import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('device OpenAPI contract', () => {
  it('documents all device operations', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toHaveProperty('/biometric/devices/challenge');
    expect(response.body.paths).toHaveProperty('/biometric/devices/me');
    expect(response.body.paths).toHaveProperty('/biometric/devices');
    expect(response.body.paths).toHaveProperty('/biometric/devices/{id}');
    expect(response.body.paths['/biometric/devices'].get).toBeDefined();
  });

  it('defines student access for challenge and registration', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/biometric/devices/challenge'].post['x-required-access']).toBe(
      'STUDENT',
    );
    expect(response.body.paths['/biometric/devices'].post['x-required-access']).toBe(
      'STUDENT',
    );
    expect(response.body.paths['/biometric/devices/me'].get['x-required-access']).toBe(
      'STUDENT',
    );
  });

  it('defines administrator access for device revocation', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.body.paths['/biometric/devices'].get['x-required-access']).toBe(
      'SUPER_ADMIN',
    );
    expect(response.body.paths['/biometric/devices/{id}'].delete['x-required-access']).toBe(
      'ADMIN_OR_SUPER_ADMIN',
    );
    expect(
      response.body.paths['/biometric/devices/{id}'].delete.description,
    ).toContain('Physically deletes the device binding');
  });

  it('documents implemented device operations', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(
      response.body.paths['/biometric/devices/challenge'].post['x-implementation-status'],
    ).toBe('implemented');
    expect(
      response.body.paths['/biometric/devices'].post['x-implementation-status'],
    ).toBe('implemented');
    expect(
      response.body.paths['/biometric/devices'].get['x-implementation-status'],
    ).toBe('implemented');
    expect(
      response.body.paths['/biometric/devices/{id}'].delete['x-implementation-status'],
    ).toBe('implemented');
  });

  it('includes the required revocation path parameter', async () => {
    const response = await request(app).get('/api/openapi.json');
    const operation = response.body.paths['/biometric/devices/{id}'].delete;

    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'id', in: 'path', required: true }),
      ]),
    );
  });
});
