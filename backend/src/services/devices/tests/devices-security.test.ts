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
  vi.stubEnv('JWT_SECRET', 'devices-security-test-secret-with-at-least-thirty-two');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('biometric device security requirements', () => {
  it('rejects cross-student-looking registration payloads safely', async () => {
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
        matricule_number: 'STU-OTHER',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_DEVICE_REGISTRATION');
  });

  it('does not expose SQL injection input in the response', async () => {
    const response = await request(app).delete(
      '/api/biometric/devices/12;DROP%20TABLE%20devices.biometric_devices',
    );

    expect(JSON.stringify(response.body)).not.toContain('DROP TABLE');
  });

  it('does not accept PIN fallback metadata as a device registration', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({ authentication_mode: 'PIN', hardware_backed: false });

    expect(response.status).toBe(400);
  });

  it('does not expose password or biometric template fields', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .set('authorization', `Bearer ${studentToken()}`)
      .send({
        password: 'PASSWORD-DATA',
        fingerprint_template: 'FINGERPRINT-DATA',
      });

    expect(JSON.stringify(response.body)).not.toContain('PASSWORD-DATA');
    expect(JSON.stringify(response.body)).not.toContain('FINGERPRINT-DATA');
  });
});
