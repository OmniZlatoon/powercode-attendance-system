import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';

const app = createApp();
const queryMock = vi.mocked(pool.query);

beforeEach(() => {
  queryMock.mockReset();
});

describe('identity security requirements', () => {
  it('rejects oversized login bodies safely', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('content-type', 'application/json')
      .send(JSON.stringify({
        email: 'staff@example.edu',
        password: 'A'.repeat(1024 * 1024 + 1),
      }));

    expect(response.status).not.toBe(200);
  });

  it('does not expose password values in malformed JSON errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await request(app)
      .post('/api/auth/login')
      .set('content-type', 'application/json')
      .send('{"email":"staff@example.edu","password":"PRIVATE-PASSWORD"');

    expect(response.status).toBe(400);
    expect(JSON.stringify(log.mock.calls)).not.toContain('PRIVATE-PASSWORD');
  });

  it('does not process staff account creation without a bearer token', async () => {
    const response = await request(app)
      .post('/api/staff')
      .send({
        staff_name: 'New Lecturer',
        email: 'lecturer@example.edu',
        password: 'password',
        role: 'LECTURER',
      });

    expect(response.status).toBe(401);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose SQL injection input in identity responses', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: "staff@example.edu'; DROP TABLE identity.staff; --",
        password: 'password',
      });

    expect(JSON.stringify(response.body)).not.toContain('DROP TABLE');
  });
});
