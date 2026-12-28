import {
  ApiClientError,
  createDeviceEnrollmentChallenge,
  registerBiometricDevice,
  type DevicePlatform,
  type BiometricDeviceRegistrationInput,
} from './api';
import {
  activateDeviceKey,
  registerDevice,
} from '../native/biometricAttendance';
import { Platform } from 'react-native';

type PendingEnrollment = {
  challengeId: string;
  registration: BiometricDeviceRegistrationInput;
};

let pendingEnrollment: PendingEnrollment | null = null;
let registrationInFlight: Promise<void> | null = null;

export async function registerDeviceForCurrentPlatform(
  accessToken: string,
  studentId: string,
): Promise<void> {
  const platform: DevicePlatform =
    Platform.OS === 'android'
      ? 'ANDROID'
      : Platform.OS === 'ios'
      ? 'IOS'
      : (() => {
          throw new Error(
            'Device enrollment is only supported on Android and iOS.',
          );
        })();
  if (registrationInFlight) return registrationInFlight;
  const attempt = submitDeviceEnrollment(accessToken, studentId, platform);
  registrationInFlight = attempt;
  try {
    await attempt;
  } finally {
    registrationInFlight = null;
  }
}

async function submitDeviceEnrollment(
  accessToken: string,
  studentId: string,
  platform: DevicePlatform,
): Promise<void> {
  if (!pendingEnrollment) {
    const challenge = await createDeviceEnrollmentChallenge(accessToken);
    const key = await registerDevice(
      challenge.challenge_id,
      challenge.challenge,
    );
    pendingEnrollment = {
      challengeId: challenge.challenge_id,
      registration: {
        challenge_id: challenge.challenge_id,
        challenge: challenge.challenge,
        platform,
        key_id: key.keyId,
        public_key_format: key.publicKeyFormat,
        public_key: key.publicKey,
        proof_signature: key.proofSignature,
      },
    };
  }

  const pending = pendingEnrollment;
  try {
    await registerBiometricDevice(accessToken, pending.registration);
    if (platform === 'ANDROID') {
      await activateDeviceKey(pending.challengeId, studentId);
    }
    pendingEnrollment = null;
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      [
        'DEVICE_CHALLENGE_INVALID',
        'DEVICE_PROOF_INVALID',
        'DEVICE_ALREADY_REGISTERED',
        'DEVICE_REGISTRATION_CONFLICT',
        'INVALID_DEVICE_REGISTRATION',
      ].includes(error.code)
    ) {
      pendingEnrollment = null;
    }
    throw error;
  }
}
