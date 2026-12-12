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

describe('device revocation requirements', () => {
  it('treats revocation as planned rather than successful', async () => {
    const response = await request(app).delete('/api/biometric/devices/12');

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not delete the device row or simulate revoked_at', async () => {
    const response = await request(app).delete('/api/biometric/devices/12');

    expect(response.body).not.toHaveProperty('revoked_at');
    expect(response.body).not.toHaveProperty('status', 'REVOKED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not accept an unknown revocation ID as successful', async () => {
    const response = await request(app).delete('/api/biometric/devices/not-an-id');

    expect(response.status).not.toBe(200);
    expect(response.status).not.toBe(204);
  });
});
