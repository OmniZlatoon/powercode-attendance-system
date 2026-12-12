import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('device attestation requirements', () => {
  it('does not accept Android registration before attestation implementation', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({
        platform: 'ANDROID',
        security_level: 'STRONGBOX',
        attestation: 'android-attestation',
      });

    expect(response.status).toBe(501);
  });

  it('does not accept iOS registration before attestation implementation', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({
        platform: 'IOS',
        security_level: 'SECURE_ENCLAVE',
        attestation: 'ios-attestation',
      });

    expect(response.status).toBe(501);
  });

  it('does not expose attestation evidence in planned responses', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({ attestation: 'PRIVATE-ATTESTATION-DATA' });

    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-ATTESTATION-DATA');
  });
});
