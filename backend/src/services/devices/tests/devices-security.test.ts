import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';

const app = createApp();

describe('biometric device security requirements', () => {
  it('rejects cross-student-looking registration payloads safely', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({
        matricule_number: 'STU-OTHER',
        key_id: 'student-one-key',
      });

    expect(response.status).toBe(501);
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
      .send({ authentication_mode: 'PIN', hardware_backed: false });

    expect(response.status).toBe(501);
  });

  it('does not expose password or biometric template fields', async () => {
    const response = await request(app)
      .post('/api/biometric/devices')
      .send({
        password: 'PASSWORD-DATA',
        fingerprint_template: 'FINGERPRINT-DATA',
      });

    expect(JSON.stringify(response.body)).not.toContain('PASSWORD-DATA');
    expect(JSON.stringify(response.body)).not.toContain('FINGERPRINT-DATA');
  });
});
