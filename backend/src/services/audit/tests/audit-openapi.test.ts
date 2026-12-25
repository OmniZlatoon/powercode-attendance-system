import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('audit OpenAPI contract', () => {
  it('documents the audit listing endpoint', async () => {
    const response = await request(app).get('/api/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.paths['/audit'].get).toMatchObject({
      operationId: 'listAuditEvents',
      tags: ['Audit'],
      'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
      'x-implementation-status': 'planned',
      'x-contract-status': 'approved',
    });
  });

  it('requires bearer authentication in the audit contract', async () => {
    const response = await request(app).get('/api/openapi.json');
    const operation = response.body.paths['/audit'].get;

    expect(operation.security).toEqual([{ bearerAuth: [] }]);
  });

  it('documents 401, 403, and 501 responses', async () => {
    const response = await request(app).get('/api/openapi.json');
    const operation = response.body.paths['/audit'].get;

    expect(operation.responses).toHaveProperty('401');
    expect(operation.responses).toHaveProperty('403');
    expect(operation.responses).toHaveProperty('501');
    expect(operation.responses['200'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/AuditEventPage',
    });
    expect(response.body.components.schemas.AuditEvent.properties).not.toHaveProperty(
      'metadata_json',
    );
  });
});
