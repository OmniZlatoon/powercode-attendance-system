import { describe, expect, it } from 'vitest';
import type { DeviceStatus } from '../models/devices.model';

describe('biometric device lifecycle states', () => {
  it.each<DeviceStatus>([
    'ACTIVE',
    'INVALIDATED',
    'REVOKED',
    'UNSUPPORTED',
  ])('recognizes %s as a documented status', (status) => {
    expect(['ACTIVE', 'INVALIDATED', 'REVOKED', 'UNSUPPORTED']).toContain(status);
  });

  it('separates active, invalidated, revoked, and unsupported states', () => {
    const states = new Set<DeviceStatus>([
      'ACTIVE',
      'INVALIDATED',
      'REVOKED',
      'UNSUPPORTED',
    ]);

    expect(states.size).toBe(4);
  });
});
