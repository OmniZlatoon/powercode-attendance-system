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

export type DeviceKeyRegistration = {
  algorithm: 'ECDSA_P256';
  keyId: string;
  publicKey: string;
  publicKeyFormat: 'SPKI_DER_BASE64';
  proofSignature: string;
};

export type DeviceSignature = {
  signature: string;
};

export type BiometricLoginSignature = DeviceSignature & {
  keyId: string;
};

export type BiometricDeviceErrorCode =
  | 'BIOMETRIC_UNSUPPORTED'
  | 'BIOMETRIC_NOT_ENROLLED'
  | 'BIOMETRIC_TEMPORARILY_UNAVAILABLE'
  | 'BIOMETRIC_AUTHENTICATION_CANCELLED'
  | 'BIOMETRIC_STATUS_UNKNOWN'
  | 'BIOMETRIC_CHECK_FAILED'
  | 'BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED'
  | 'CHALLENGE_INVALID'
  | 'KEY_NOT_AVAILABLE'
  | 'KEY_INVALIDATED'
  | 'KEY_CHALLENGE_MISMATCH'
  | 'KEY_GENERATION_FAILED'
  | 'KEY_PROMOTION_FAILED'
  | 'KEY_SECURITY_CHECK_FAILED'
  | 'HARDWARE_BACKED_KEY_REQUIRED'
  | 'INVALID_SIGNING_PAYLOAD'
  | 'INVALID_KEY'
  | 'BIOMETRIC_OPERATION_FAILED';

const biometricDeviceErrorMessages: Record<BiometricDeviceErrorCode, string> = {
  BIOMETRIC_UNSUPPORTED: 'This device does not support the required biometric hardware.',
  BIOMETRIC_NOT_ENROLLED: 'Enroll a fingerprint or strong biometric in device settings, then try again.',
  BIOMETRIC_TEMPORARILY_UNAVAILABLE: 'Biometric hardware is temporarily unavailable. Try again later.',
  BIOMETRIC_AUTHENTICATION_CANCELLED: 'Biometric confirmation was cancelled. Try again.',
  BIOMETRIC_STATUS_UNKNOWN: 'Biometric availability could not be determined. Try again.',
  BIOMETRIC_CHECK_FAILED: 'Biometric availability could not be checked. Try again.',
  BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED:
    'This device cannot invalidate its key when biometrics change. Use a compatible device.',
  CHALLENGE_INVALID: 'The server enrollment challenge was invalid. Request a new one and try again.',
  KEY_INVALIDATED: 'The existing device key is unavailable. Verified re-enrollment is required.',
  KEY_CHALLENGE_MISMATCH:
    'This pending device key belongs to a different enrollment attempt. Request a new challenge.',
  KEY_GENERATION_FAILED: 'The secure device key could not be created. Try again.',
  KEY_PROMOTION_FAILED:
    'The device was registered, but its secure key could not be activated locally. Contact support before retrying.',
  KEY_SECURITY_CHECK_FAILED: 'This device key does not meet the required security policy.',
  HARDWARE_BACKED_KEY_REQUIRED: 'A hardware-backed secure key is required on this device.',
  INVALID_SIGNING_PAYLOAD: 'The signing request is invalid. Try again.',
  INVALID_KEY: 'The device returned invalid key data. Registration was stopped.',
  BIOMETRIC_OPERATION_FAILED: 'The biometric operation failed. Try again.',
  KEY_NOT_AVAILABLE:
    'The registered biometric key could not be matched on this phone. Sign in with your password once to restore the device key, or contact support.',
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
  registerDevice?: (challengeId: string, challenge: string) => Promise<unknown>;
  activateDeviceKey?: (challengeId: string, studentId: string) => Promise<unknown>;
  activateRegisteredDeviceKey?: (
    studentId: string,
    registeredKeyId: string,
  ) => Promise<unknown>;
  signAttendance?: (message: string, studentId: string) => Promise<unknown>;
  signAttendanceNonce?: (nonce: string, studentId: string) => Promise<unknown>;
  signBiometricLogin?: (message: string, studentId: string) => Promise<unknown>;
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
    typeof value.proofSignature === 'string' &&
    value.proofSignature.length >= 12 &&
    value.proofSignature.length <= 128 &&
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value.proofSignature,
    )
  );
}

function isDeviceSignature(value: unknown): value is DeviceSignature {
  return (
    isRecord(value) &&
    typeof value.signature === 'string' &&
    value.signature.length >= 12 &&
    value.signature.length <= 128 &&
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value.signature,
    )
  );
}

function isBiometricLoginSignature(
  value: unknown,
): value is BiometricLoginSignature {
  return (
    isRecord(value) &&
    typeof value.keyId === 'string' &&
    /^[a-f0-9]{64}$/.test(value.keyId) &&
    isDeviceSignature(value)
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

export async function registerDevice(
  challengeId: string,
  challenge: string,
): Promise<DeviceKeyRegistration> {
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
    result = await nativeModule.registerDevice(challengeId, challenge);
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
  if (!isDeviceKeyRegistration(result)) {
    throw new Error('The native biometric module returned invalid device-key metadata.');
  }

  return result;
}

export async function activateDeviceKey(
  challengeId: string,
  studentId: string,
): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error('Challenge-bound device-key activation is only supported on Android.');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric device-registration module is not installed.');
  }
  if (typeof nativeModule.activateDeviceKey !== 'function') {
    throw new Error('The native biometric device-registration module is not installed.');
  }

  try {
    await nativeModule.activateDeviceKey(challengeId, studentId);
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
}

export async function activateRegisteredDeviceKey(
  studentId: string,
  registeredKeyId: string,
): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new Error(
      'Registered Android device-key recovery is only supported on Android.',
    );
  }
  if (
    !/^[A-Za-z0-9-]{1,30}$/.test(studentId) ||
    !/^[a-f0-9]{64}$/.test(registeredKeyId)
  ) {
    throw new BiometricDeviceError('KEY_NOT_AVAILABLE');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric device-registration module is not installed.');
  }
  if (typeof nativeModule.activateRegisteredDeviceKey !== 'function') {
    throw new Error('The native biometric key-recovery module is not installed.');
  }

  try {
    await nativeModule.activateRegisteredDeviceKey(studentId, registeredKeyId);
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
}

export async function signAttendance(
  message: string,
  studentId: string,
): Promise<DeviceSignature> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Biometric signing is only supported on Android and iOS.');
  }
  if (!message || message.length > 65_536) {
    throw new BiometricDeviceError('INVALID_SIGNING_PAYLOAD');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric signing module is not installed.');
  }
  if (typeof nativeModule.signAttendance !== 'function') {
    throw new Error('The native biometric signing module is not installed.');
  }

  let result: unknown;
  try {
    result = await nativeModule.signAttendance(message, studentId);
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
  if (!isDeviceSignature(result)) {
    throw new Error('The native biometric module returned an invalid signature.');
  }
  return result;
}

/**
 * Signs an online attendance challenge nonce (SRS FR-14). The native module
 * decodes the base64url nonce and signs its exact 32 bytes after a fresh
 * biometric-only prompt; the server rejects a signature over the text form.
 */
export async function signAttendanceNonce(
  nonce: string,
  studentId: string,
): Promise<DeviceSignature> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Biometric signing is only supported on Android and iOS.');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(nonce)) {
    throw new BiometricDeviceError('INVALID_SIGNING_PAYLOAD');
  }
  if (!/^[A-Za-z0-9-]{1,30}$/.test(studentId)) {
    throw new BiometricDeviceError('KEY_NOT_AVAILABLE');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (
    !isNativeBiometricAttendanceModule(nativeModule) ||
    typeof nativeModule.signAttendanceNonce !== 'function'
  ) {
    throw new Error('The native biometric signing module is not installed.');
  }

  let result: unknown;
  try {
    result = await nativeModule.signAttendanceNonce(nonce, studentId);
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
  if (!isDeviceSignature(result)) {
    throw new Error('The native biometric module returned an invalid signature.');
  }
  return result;
}

export async function signBiometricLogin(
  message: string,
  studentId: string,
): Promise<BiometricLoginSignature> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Biometric sign-in is only supported on Android and iOS.');
  }
  if (!message || message.length > 65_536) {
    throw new BiometricDeviceError('INVALID_SIGNING_PAYLOAD');
  }
  if (!/^[A-Za-z0-9-]{1,30}$/.test(studentId)) {
    throw new BiometricDeviceError('KEY_NOT_AVAILABLE');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric sign-in module is not installed.');
  }
  if (typeof nativeModule.signBiometricLogin !== 'function') {
    throw new Error('The native biometric sign-in module is not installed.');
  }

  let result: unknown;
  try {
    result = await nativeModule.signBiometricLogin(message, studentId);
  } catch (error) {
    throw mapNativeBiometricError(error);
  }
  if (!isBiometricLoginSignature(result)) {
    throw new Error('The native biometric module returned an invalid signature.');
  }
  return result;
}
