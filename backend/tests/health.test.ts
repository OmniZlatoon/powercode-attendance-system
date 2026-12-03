import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';

const app = createApp();

afterAll(async () => {
  await pool.end();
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
});
