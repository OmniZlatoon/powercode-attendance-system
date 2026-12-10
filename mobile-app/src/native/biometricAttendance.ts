import { NativeModules, Platform } from 'react-native';

export type BiometricAvailabilityReason =
  | 'available'
  | 'unsupported'
  | 'not_enrolled'
  | 'temporarily_unavailable'
  | 'passcode_not_set'
  | 'unknown';

export type BiometricAvailability = {
  available: boolean;
  reason: BiometricAvailabilityReason;
};

export type DeviceKeySecurityLevel = 'STRONGBOX' | 'TEE' | 'SECURE_ENCLAVE';

export type DeviceKeyRegistration = {
  algorithm: 'ECDSA_P256';
  keyId: string;
  publicKey: string;
  publicKeyFormat: 'SPKI_DER_BASE64';
  securityLevel: DeviceKeySecurityLevel;
};

export type BiometricDeviceErrorCode =
  | 'BIOMETRIC_UNSUPPORTED'
  | 'BIOMETRIC_NOT_ENROLLED'
  | 'BIOMETRIC_TEMPORARILY_UNAVAILABLE'
  | 'BIOMETRIC_STATUS_UNKNOWN'
  | 'BIOMETRIC_CHECK_FAILED'
  | 'BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED'
  | 'KEY_INVALIDATED'
  | 'KEY_GENERATION_FAILED'
  | 'KEY_SECURITY_CHECK_FAILED'
  | 'HARDWARE_BACKED_KEY_REQUIRED'
  | 'INVALID_KEY'
  | 'BIOMETRIC_OPERATION_FAILED';

const biometricDeviceErrorMessages: Record<BiometricDeviceErrorCode, string> = {
  BIOMETRIC_UNSUPPORTED: 'This device does not support the required biometric hardware.',
  BIOMETRIC_NOT_ENROLLED: 'Enroll a fingerprint or strong biometric in device settings, then try again.',
  BIOMETRIC_TEMPORARILY_UNAVAILABLE: 'Biometric hardware is temporarily unavailable. Try again later.',
  BIOMETRIC_STATUS_UNKNOWN: 'Biometric availability could not be determined. Try again.',
  BIOMETRIC_CHECK_FAILED: 'Biometric availability could not be checked. Try again.',
  BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED:
    'This device cannot invalidate its key when biometrics change. Use a compatible device.',
  KEY_INVALIDATED: 'The existing device key is unavailable. Verified re-enrollment is required.',
  KEY_GENERATION_FAILED: 'The secure device key could not be created. Try again.',
  KEY_SECURITY_CHECK_FAILED: 'This device key does not meet the required security policy.',
  HARDWARE_BACKED_KEY_REQUIRED: 'A hardware-backed secure key is required on this device.',
  INVALID_KEY: 'The device returned invalid key data. Registration was stopped.',
  BIOMETRIC_OPERATION_FAILED: 'The biometric operation failed. Try again.',
};

export class BiometricDeviceError extends Error {
  readonly code: BiometricDeviceErrorCode;

  constructor(code: BiometricDeviceErrorCode) {
    super(biometricDeviceErrorMessages[code]);
    this.name = 'BiometricDeviceError';
    this.code = code;
  }
}

type NativeBiometricAttendanceModule = {
  checkAvailability: () => Promise<unknown>;
  registerDevice?: () => Promise<unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBiometricAvailabilityReason(
  value: unknown,
): value is BiometricAvailabilityReason {
  return (
    value === 'available' ||
    value === 'unsupported' ||
    value === 'not_enrolled' ||
    value === 'temporarily_unavailable' ||
    value === 'passcode_not_set' ||
    value === 'unknown'
  );
}

function isBiometricAvailability(
  value: unknown,
): value is BiometricAvailability {
  return (
    isRecord(value) &&
    typeof value.available === 'boolean' &&
    isBiometricAvailabilityReason(value.reason) &&
    value.available === (value.reason === 'available')
  );
}

function isNativeBiometricAttendanceModule(
  value: unknown,
): value is NativeBiometricAttendanceModule {
  return (
    isRecord(value) &&
    typeof value.checkAvailability === 'function'
  );
}

function isBiometricDeviceErrorCode(value: unknown): value is BiometricDeviceErrorCode {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(biometricDeviceErrorMessages, value)
  );
}

function mapNativeBiometricError(error: unknown): BiometricDeviceError {
  const code = isRecord(error) ? error.code : undefined;
  return new BiometricDeviceError(
    isBiometricDeviceErrorCode(code) ? code : 'BIOMETRIC_OPERATION_FAILED',
  );
}

function isDeviceKeyRegistration(value: unknown): value is DeviceKeyRegistration {
  return (
    isRecord(value) &&
    value.algorithm === 'ECDSA_P256' &&
    typeof value.keyId === 'string' &&
    /^[a-f0-9]{64}$/.test(value.keyId) &&
    typeof value.publicKey === 'string' &&
    value.publicKey.length > 0 &&
    value.publicKeyFormat === 'SPKI_DER_BASE64' &&
    (value.securityLevel === 'STRONGBOX' ||
      value.securityLevel === 'TEE' ||
      value.securityLevel === 'SECURE_ENCLAVE')
  );
}

export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Biometric availability is only supported on Android and iOS.');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric availability module is not installed.');
  }

  let result: unknown;
  try {
    result = await nativeModule.checkAvailability();
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
  if (!isBiometricAvailability(result)) {
    throw new Error('The native biometric module returned an invalid response.');
  }

  return result;
}

export async function registerDevice(): Promise<DeviceKeyRegistration> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Device key registration is only supported on Android and iOS.');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric device-registration module is not installed.');
  }
  if (typeof nativeModule.registerDevice !== 'function') {
    throw new Error('The native biometric device-registration module is not installed.');
  }

  let result: unknown;
  try {
    result = await nativeModule.registerDevice();
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
  if (!isDeviceKeyRegistration(result)) {
    throw new Error('The native biometric module returned invalid device-key metadata.');
  }

  return result;
}
