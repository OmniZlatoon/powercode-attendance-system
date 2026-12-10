jest.mock('react-native', () => ({
  NativeModules: {
    BiometricAttendance: {
      checkAvailability: jest.fn(),
      registerDevice: jest.fn(),
    },
  },
  Platform: {
    OS: 'android',
  },
}));

import { NativeModules } from 'react-native';
import {
  checkBiometricAvailability,
  registerDevice,
} from './biometricAttendance';

const nativeCheckAvailability = jest.mocked(
  NativeModules.BiometricAttendance.checkAvailability,
);
const nativeRegisterDevice = jest.mocked(
  NativeModules.BiometricAttendance.registerDevice,
);

beforeEach(() => {
  nativeCheckAvailability.mockReset();
  nativeRegisterDevice.mockReset();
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

test('maps native availability failures to safe user-facing errors', async () => {
  nativeCheckAvailability.mockRejectedValue({
    code: 'BIOMETRIC_TEMPORARILY_UNAVAILABLE',
    message: 'vendor detail',
  });

  await expect(checkBiometricAvailability()).rejects.toMatchObject({
    name: 'BiometricDeviceError',
    code: 'BIOMETRIC_TEMPORARILY_UNAVAILABLE',
    message: 'Biometric hardware is temporarily unavailable. Try again later.',
  });
});

test('preserves biometric availability with a native binary without registerDevice', async () => {
  const module = NativeModules.BiometricAttendance;
  const registerDeviceImplementation = module.registerDevice;
  delete module.registerDevice;
  nativeCheckAvailability.mockResolvedValue({
    available: true,
    reason: 'available',
  });

  try {
    await expect(checkBiometricAvailability()).resolves.toEqual({
      available: true,
      reason: 'available',
    });
    await expect(registerDevice()).rejects.toThrow(
      'The native biometric device-registration module is not installed.',
    );
  } finally {
    module.registerDevice = registerDeviceImplementation;
  }
});

test('returns only validated public-key registration metadata', async () => {
  const registration = {
    algorithm: 'ECDSA_P256',
    keyId: 'a'.repeat(64),
    publicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
    publicKeyFormat: 'SPKI_DER_BASE64',
    securityLevel: 'TEE',
  };
  nativeRegisterDevice.mockResolvedValue(registration);

  await expect(registerDevice()).resolves.toEqual(registration);
});

test('rejects device-key metadata with unknown algorithms or security levels', async () => {
  nativeRegisterDevice.mockResolvedValue({
    algorithm: 'RSA',
    keyId: 'not-a-key-id',
    publicKey: 'private-key-material',
    publicKeyFormat: 'unknown',
    securityLevel: 'SOFTWARE',
  });

  await expect(registerDevice()).rejects.toThrow(
    'The native biometric module returned invalid device-key metadata.',
  );
});

test('maps invalidation failures to an actionable message without exposing native details', async () => {
  nativeRegisterDevice.mockRejectedValue({
    code: 'BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED',
    message: 'internal keystore detail',
  });

  await expect(registerDevice()).rejects.toMatchObject({
    name: 'BiometricDeviceError',
    code: 'BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED',
    message: 'This device cannot invalidate its key when biometrics change. Use a compatible device.',
  });
});

test('maps unknown native failures to a generic safe error', async () => {
  nativeRegisterDevice.mockRejectedValue(new Error('private exception detail'));

  await expect(registerDevice()).rejects.toMatchObject({
    name: 'BiometricDeviceError',
    code: 'BIOMETRIC_OPERATION_FAILED',
    message: 'The biometric operation failed. Try again.',
  });
});
