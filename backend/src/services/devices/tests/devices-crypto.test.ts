import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { createStudentAccessToken } from '../../identity/models/access-token';

const app = createApp();
const studentToken = () => createStudentAccessToken('LMUI-26-0001').token;

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'devices-crypto-test-secret-with-at-least-thirty-two');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('device cryptographic requirements', () => {
  it('rejects RSA and unrecognized key metadata', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({
        challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        platform: 'ANDROID',
        key_id: 'a'.repeat(64),
        public_key_format: 'SPKI_DER_BASE64',
        public_key: 'QUJD',
        attestation_object: 'YWJj',
        algorithm: 'RSA',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_DEVICE_REGISTRATION');
  });

  it('does not accept private-key registration fields', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ private_key_pem: 'PRIVATE-DATA', public_key_pem: 'PUBLIC-DATA' });

    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-DATA');
  });

  it('does not return biometric templates', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ fingerprint_template: 'TEMPLATE', face_template: 'FACE' });

    expect(response.status).toBe(400);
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
