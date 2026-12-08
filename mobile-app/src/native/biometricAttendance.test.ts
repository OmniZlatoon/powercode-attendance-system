jest.mock('react-native', () => ({
  NativeModules: {
    BiometricAttendance: {
      checkAvailability: jest.fn(),
    },
  },
  Platform: {
    OS: 'android',
  },
}));

import { NativeModules } from 'react-native';
import { checkBiometricAvailability } from './biometricAttendance';

const nativeCheckAvailability = jest.mocked(
  NativeModules.BiometricAttendance.checkAvailability,
);

beforeEach(() => {
  nativeCheckAvailability.mockReset();
});

test('returns the native strong-biometric availability result', async () => {
  nativeCheckAvailability.mockResolvedValue({
    available: true,
    reason: 'available',
  });

  await expect(checkBiometricAvailability()).resolves.toEqual({
    available: true,
    reason: 'available',
  });
});

test('preserves unavailable hardware/enrolment results', async () => {
  nativeCheckAvailability.mockResolvedValue({
    available: false,
    reason: 'not_enrolled',
  });

  await expect(checkBiometricAvailability()).resolves.toEqual({
    available: false,
    reason: 'not_enrolled',
  });
});

test('rejects malformed native responses instead of treating them as available', async () => {
  nativeCheckAvailability.mockResolvedValue({
    available: true,
    reason: 'not_enrolled',
  });

  await expect(checkBiometricAvailability()).rejects.toThrow(
    'The native biometric module returned an invalid response.',
  );
});
