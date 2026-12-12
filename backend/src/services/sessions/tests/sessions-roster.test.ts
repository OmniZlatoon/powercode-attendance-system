import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('session attendance roster requirements', () => {
  it('does not return a roster in the planned state', async () => {
    const response = await request(app).get('/api/sessions/12/attendance');

    expect(response.status).toBe(501);
  });

  it('does not expose password or private-key roster fields', async () => {
    const response = await request(app)
      .get('/api/sessions/12/attendance')
      .query({
        password: 'PASSWORD-DATA',
        private_key: 'PRIVATE-DATA',
      });

    expect(JSON.stringify(response.body)).not.toContain('PASSWORD-DATA');
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-DATA');
  });

  it('does not expose biometric templates in roster responses', async () => {
    const response = await request(app)
      .get('/api/sessions/12/attendance')
      .query({ fingerprint_template: 'TEMPLATE-DATA' });

    expect(JSON.stringify(response.body)).not.toContain('TEMPLATE-DATA');
  });
});
