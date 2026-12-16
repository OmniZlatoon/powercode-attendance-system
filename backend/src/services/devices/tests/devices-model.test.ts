import { describe, expect, it } from 'vitest';
import type {
  BiometricDevice,
  DevicePlatform,
  DeviceStatus,
} from '../models/devices.model';

describe('biometric device model', () => {
  it('allows only Android or iOS platforms', () => {
    const platforms: DevicePlatform[] = ['ANDROID', 'IOS'];

    expect(platforms).toEqual(['ANDROID', 'IOS']);
  });

  it('allows only the documented device statuses', () => {
    const statuses: DeviceStatus[] = [
      'ACTIVE',
      'INVALIDATED',
      'REVOKED',
      'UNSUPPORTED',
    ];

    expect(statuses).toHaveLength(4);
  });

  it('defines public-key metadata without private-key fields', () => {
    const device: BiometricDevice = {
      id: '4',
      matricule_number: 'STU-001',
      platform: 'ANDROID',
      key_id: 'android-key-1',
      public_key_pem: '-----BEGIN PUBLIC KEY-----',
      security_level: 'STRONGBOX',
      status: 'ACTIVE',
    };

    expect(device).not.toHaveProperty('private_key');
    expect(device).not.toHaveProperty('fingerprint_template');
    expect(device).not.toHaveProperty('face_template');
  });

  it('allows security level to be null', () => {
    const device: BiometricDevice = {
      id: '5',
      matricule_number: 'STU-002',
      platform: 'IOS',
      key_id: 'ios-key-1',
      public_key_pem: '-----BEGIN PUBLIC KEY-----',
      security_level: null,
      status: 'UNSUPPORTED',
    };

    expect(device.security_level).toBeNull();
  });
});
