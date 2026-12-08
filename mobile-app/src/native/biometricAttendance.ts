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

type NativeBiometricAttendanceModule = {
  checkAvailability: () => Promise<unknown>;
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
  return isRecord(value) && typeof value.checkAvailability === 'function';
}

export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('Biometric availability is only supported on Android and iOS.');
  }

  const nativeModule: unknown = NativeModules.BiometricAttendance;
  if (!isNativeBiometricAttendanceModule(nativeModule)) {
    throw new Error('The native biometric availability module is not installed.');
  }

  const result = await nativeModule.checkAvailability();
  if (!isBiometricAvailability(result)) {
    throw new Error('The native biometric module returned an invalid response.');
  }

  return result;
}
