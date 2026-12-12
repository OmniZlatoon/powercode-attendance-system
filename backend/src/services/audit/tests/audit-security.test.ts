import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('audit security requirements', () => {
  it('does not expose password fields in the planned response', async () => {
    const response = await request(app)
      .get('/api/audit')
      .query({ actor_id: '1', password: 'secret' });

    expect(JSON.stringify(response.body)).not.toContain('secret');
  });

  it('does not expose private key fields in the planned response', async () => {
    const response = await request(app)
      .get('/api/audit')
      .query({ private_key: 'PRIVATE-DATA' });

    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-DATA');
  });

  it('does not accept audit modification methods', async () => {
    const patchResponse = await request(app).patch('/api/audit').send({ outcome: 'SUCCESS' });
    const deleteResponse = await request(app).delete('/api/audit');

    expect(patchResponse.status).toBe(404);
    expect(deleteResponse.status).toBe(404);
  });

  it('does not perform audit queries for malformed route attempts', async () => {
    const response = await request(app)
      .get('/api/audit')
      .query({ actor_type: "'; DROP TABLE audit.security_audit_logs; --" });

    expect(response.status).toBe(501);
  });
});
