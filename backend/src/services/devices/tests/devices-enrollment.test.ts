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

describe('biometric device enrollment requirements', () => {
  it('does not issue an enrollment challenge in the planned state', async () => {
    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .send({});

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('does not register a device in the planned state', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({
        platform: 'ANDROID',
        key_id: 'android-key-1',
        public_key_pem: 'valid-looking-public-key',
        security_level: 'STRONGBOX',
      });

    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not expose a 32-byte challenge before implementation', async () => {
    const response = await request(app)
      .post('/api/biometric/devices/challenge')
      .send({});

    expect(response.body).not.toHaveProperty('nonce_bytes');
  });
});
