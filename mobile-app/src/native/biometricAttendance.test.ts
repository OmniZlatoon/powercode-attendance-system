jest.mock('react-native', () => ({
  NativeModules: {
    BiometricAttendance: {
      checkAvailability: jest.fn(),
      registerDevice: jest.fn(),
      activateDeviceKey: jest.fn(),
      activateRegisteredDeviceKey: jest.fn(),
      signAttendance: jest.fn(),
      signAttendanceNonce: jest.fn(),
      signBiometricLogin: jest.fn(),
    },
  },
  Platform: {
    OS: 'android',
  },
}));

import { NativeModules } from 'react-native';
import {
  activateDeviceKey,
  activateRegisteredDeviceKey,
  checkBiometricAvailability,
  registerDevice,
  signAttendance,
  signAttendanceNonce,
  signBiometricLogin,
} from './biometricAttendance';

const nativeCheckAvailability = jest.mocked(
  NativeModules.BiometricAttendance.checkAvailability,
);
const nativeRegisterDevice = jest.mocked(
  NativeModules.BiometricAttendance.registerDevice,
);
const nativeActivateDeviceKey = jest.mocked(
  NativeModules.BiometricAttendance.activateDeviceKey,
);
const nativeActivateRegisteredDeviceKey = jest.mocked(
  NativeModules.BiometricAttendance.activateRegisteredDeviceKey,
);
const nativeSignAttendance = jest.mocked(
  NativeModules.BiometricAttendance.signAttendance,
);
const nativeSignAttendanceNonce = jest.mocked(
  NativeModules.BiometricAttendance.signAttendanceNonce,
);
const nativeSignBiometricLogin = jest.mocked(
  NativeModules.BiometricAttendance.signBiometricLogin,
);

beforeEach(() => {
  nativeCheckAvailability.mockReset();
  nativeRegisterDevice.mockReset();
  nativeActivateDeviceKey.mockReset();
  nativeActivateRegisteredDeviceKey.mockReset();
  nativeSignAttendance.mockReset();
  nativeSignAttendanceNonce.mockReset();
  nativeSignBiometricLogin.mockReset();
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
    await expect(
      registerDevice('c3c6b96f-1969-4dfb-90cc-dedbe185ff56', 'A'.repeat(43)),
    ).rejects.toThrow(
      'The native biometric device-registration module is not installed.',
    );
  } finally {
    module.registerDevice = registerDeviceImplementation;
  }
});

test('returns only validated public-key and biometric proof metadata', async () => {
  const registration = {
    algorithm: 'ECDSA_P256',
    keyId: 'a'.repeat(64),
    publicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
    publicKeyFormat: 'SPKI_DER_BASE64',
    proofSignature: 'A'.repeat(96),
  };
  nativeRegisterDevice.mockResolvedValue(registration);

  await expect(
    registerDevice('c3c6b96f-1969-4dfb-90cc-dedbe185ff56', 'A'.repeat(43)),
  ).resolves.toEqual(registration);
  expect(nativeRegisterDevice).toHaveBeenCalledWith(
    'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    'A'.repeat(43),
  );
});

test('rejects device-key metadata without a valid proof signature', async () => {
  nativeRegisterDevice.mockResolvedValue({
    algorithm: 'ECDSA_P256',
    keyId: 'a'.repeat(64),
    publicKey: 'public-key',
    publicKeyFormat: 'SPKI_DER_BASE64',
    proofSignature: 'bad signature',
  });

  await expect(
    registerDevice('c3c6b96f-1969-4dfb-90cc-dedbe185ff56', 'A'.repeat(43)),
  ).rejects.toThrow(
    'The native biometric module returned invalid device-key metadata.',
  );
});

test('maps invalidation failures to an actionable message without exposing native details', async () => {
  nativeRegisterDevice.mockRejectedValue({
    code: 'BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED',
    message: 'internal keystore detail',
  });

  await expect(
    registerDevice('c3c6b96f-1969-4dfb-90cc-dedbe185ff56', 'A'.repeat(43)),
  ).rejects.toMatchObject({
    name: 'BiometricDeviceError',
    code: 'BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED',
    message: 'This device cannot invalidate its key when biometrics change. Use a compatible device.',
  });
});

test('maps unknown native failures to a generic safe error', async () => {
  nativeRegisterDevice.mockRejectedValue(new Error('private exception detail'));

  await expect(
    registerDevice('c3c6b96f-1969-4dfb-90cc-dedbe185ff56', 'A'.repeat(43)),
  ).rejects.toMatchObject({
    name: 'BiometricDeviceError',
    code: 'BIOMETRIC_OPERATION_FAILED',
    message: 'The biometric operation failed. Try again.',
  });
});

test('activates only a server-registered Android key by its challenge ID', async () => {
  await expect(
    activateDeviceKey(
      'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
      'LMUI-26-0001',
    ),
  ).resolves.toBeUndefined();
  expect(nativeActivateDeviceKey).toHaveBeenCalledWith(
    'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    'LMUI-26-0001',
  );
});

test('repairs the active alias only for the server-registered key ID', async () => {
  await expect(
    activateRegisteredDeviceKey('LMUI-26-0001', 'a'.repeat(64)),
  ).resolves.toBeUndefined();
  expect(nativeActivateRegisteredDeviceKey).toHaveBeenCalledWith(
    'LMUI-26-0001',
    'a'.repeat(64),
  );
});

test('returns a signature only after the native biometric signing operation', async () => {
  nativeSignAttendance.mockResolvedValue({ signature: 'A'.repeat(96) });

  await expect(
    signAttendance('attendance-transcript', 'LMUI-26-0001'),
  ).resolves.toEqual({ signature: 'A'.repeat(96) });
  expect(nativeSignAttendance).toHaveBeenCalledWith(
    'attendance-transcript',
    'LMUI-26-0001',
  );
});

test('rejects invalid signature responses from native code', async () => {
  nativeSignAttendance.mockResolvedValue({ signature: 'not-a-signature' });

  await expect(
    signAttendance('attendance-transcript', 'LMUI-26-0001'),
  ).rejects.toThrow(
    'The native biometric module returned an invalid signature.',
  );
});

test('returns a server-challenge signature from biometric-only native login', async () => {
  nativeSignBiometricLogin.mockResolvedValue({
    signature: 'A'.repeat(96),
    keyId: 'a'.repeat(64),
  });

  await expect(
    signBiometricLogin(
      'powercode-attendance:student-biometric-login:v1\nchallenge',
      'LMUI-26-0001',
    ),
  ).resolves.toEqual({
    signature: 'A'.repeat(96),
    keyId: 'a'.repeat(64),
  });
  expect(nativeSignBiometricLogin).toHaveBeenCalledWith(
    'powercode-attendance:student-biometric-login:v1\nchallenge',
    'LMUI-26-0001',
  );
});

test('rejects a biometric login result without its public-key identifier', async () => {
  nativeSignBiometricLogin.mockResolvedValue({ signature: 'A'.repeat(96) });

  await expect(
    signBiometricLogin('biometric-login-transcript', 'LMUI-26-0001'),
  ).rejects.toThrow(
    'The native biometric module returned an invalid signature.',
  );
});

test('explains when no local registered key can sign a biometric login', async () => {
  nativeSignBiometricLogin.mockRejectedValue({ code: 'KEY_NOT_AVAILABLE' });

  await expect(
    signBiometricLogin('biometric-login-transcript', 'LMUI-26-0001'),
  ).rejects.toMatchObject({
    name: 'BiometricDeviceError',
    code: 'KEY_NOT_AVAILABLE',
    message:
      'The registered biometric key could not be matched on this phone. Sign in with your password once to restore the device key, or contact support.',
  });
});

const sampleNonce = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';

test('passes the base64url nonce to native code for raw-byte signing', async () => {
  nativeSignAttendanceNonce.mockResolvedValue({ signature: 'A'.repeat(96) });

  await expect(signAttendanceNonce(sampleNonce, 'LMUI-26-0001')).resolves.toEqual({
    signature: 'A'.repeat(96),
  });
  expect(nativeSignAttendanceNonce).toHaveBeenCalledWith(sampleNonce, 'LMUI-26-0001');
  expect(nativeSignAttendance).not.toHaveBeenCalled();
});

test('rejects a malformed nonce before showing a biometric prompt', async () => {
  for (const nonce of ['', 'too-short', `${sampleNonce}=`, sampleNonce.replace('A', '+')]) {
    await expect(signAttendanceNonce(nonce, 'LMUI-26-0001')).rejects.toMatchObject({
      code: 'INVALID_SIGNING_PAYLOAD',
    });
  }
  expect(nativeSignAttendanceNonce).not.toHaveBeenCalled();
});

test('maps native cancellation and invalidated keys to typed errors', async () => {
  nativeSignAttendanceNonce.mockRejectedValueOnce({ code: 'BIOMETRIC_AUTHENTICATION_CANCELLED' });
  await expect(signAttendanceNonce(sampleNonce, 'LMUI-26-0001')).rejects.toMatchObject({
    code: 'BIOMETRIC_AUTHENTICATION_CANCELLED',
  });

  nativeSignAttendanceNonce.mockRejectedValueOnce({ code: 'KEY_INVALIDATED' });
  await expect(signAttendanceNonce(sampleNonce, 'LMUI-26-0001')).rejects.toMatchObject({
    code: 'KEY_INVALIDATED',
  });
});

test('rejects an invalid signature returned by native nonce signing', async () => {
  nativeSignAttendanceNonce.mockResolvedValue({ signature: 'not-a-signature' });

  await expect(signAttendanceNonce(sampleNonce, 'LMUI-26-0001')).rejects.toThrow(
    'invalid signature',
  );
});
