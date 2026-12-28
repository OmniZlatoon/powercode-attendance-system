import { Platform } from 'react-native';
import {
  createStudentBiometricLoginChallenge,
  loginStudentWithBiometrics,
  type StudentSession,
} from './api';
import {
  BiometricDeviceError,
  activateRegisteredDeviceKey,
  signBiometricLogin,
} from '../native/biometricAttendance';

export async function loginStudentBiometrically(
  matriculeNumber: string,
): Promise<StudentSession> {
  const normalizedMatricule = matriculeNumber.trim().toUpperCase();
  if (!/^LMUI-\d{2}-\d{4}$/.test(normalizedMatricule)) {
    throw new Error('Enter your matricule number to use biometric sign-in.');
  }

  const challenge = await createStudentBiometricLoginChallenge(
    normalizedMatricule,
  );
  const transcript = [
    'powercode-attendance:student-biometric-login:v1',
    challenge.challenge_id.toLowerCase(),
    challenge.challenge,
    normalizedMatricule,
  ].join('\n');
  let proof: Awaited<ReturnType<typeof signBiometricLogin>>;
  try {
    proof = await signBiometricLogin(transcript, normalizedMatricule);
  } catch (error) {
    if (
      !(error instanceof BiometricDeviceError) ||
      error.code !== 'KEY_NOT_AVAILABLE'
    ) {
      throw error;
    }
    await new Promise<void>(resolve => setTimeout(() => resolve(), 250));
    proof = await signBiometricLogin(transcript, normalizedMatricule);
  }

  const session = await loginStudentWithBiometrics({
    matricule_number: normalizedMatricule,
    challenge_id: challenge.challenge_id,
    challenge: challenge.challenge,
    proof_signature: proof.signature,
  });
  if (Platform.OS === 'android') {
    await activateRegisteredDeviceKey(normalizedMatricule, proof.keyId);
  }
  return session;
}
