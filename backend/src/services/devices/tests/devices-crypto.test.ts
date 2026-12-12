import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('device cryptographic requirements', () => {
  it('does not accept RSA or non-P-256 metadata in the planned state', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({ algorithm: 'RSA', public_key_pem: 'RSA-PUBLIC-KEY' });

    expect(response.status).toBe(501);
  });

  it('does not accept private-key registration fields', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({ private_key_pem: 'PRIVATE-DATA', public_key_pem: 'PUBLIC-DATA' });

    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-DATA');
  });

  it('does not return biometric templates', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({ fingerprint_template: 'TEMPLATE', face_template: 'FACE' });

    expect(JSON.stringify(response.body)).not.toContain('TEMPLATE');
    expect(JSON.stringify(response.body)).not.toContain('FACE');
  });

  it('rejects an oversized public-key payload before it succeeds', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ public_key_pem: 'A'.repeat(1024 * 1024 + 1) }));

    expect(response.status).not.toBe(200);
  });
});
