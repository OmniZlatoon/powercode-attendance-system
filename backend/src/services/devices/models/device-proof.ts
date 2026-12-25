import { createPublicKey, verify } from 'node:crypto';
import type { DeviceRegistrationInput } from '../controllers/device-input';

export function deviceEnrollmentTranscript(
  input: Pick<DeviceRegistrationInput, 'challenge_id' | 'challenge' | 'key_id'>,
): Buffer {
  return Buffer.from(
    [
      'powercode-attendance:device-enrollment:v1',
      input.challenge_id.toLowerCase(),
      input.challenge,
      input.key_id,
    ].join('\n'),
    'utf8',
  );
}

export function verifyDeviceEnrollmentProof(
  input: DeviceRegistrationInput,
): boolean {
  const publicKey = createPublicKey({
    key: Buffer.from(input.public_key, 'base64'),
    format: 'der',
    type: 'spki',
  });
  try {
    return verify(
      'sha256',
      deviceEnrollmentTranscript(input),
      publicKey,
      Buffer.from(input.proof_signature, 'base64'),
    );
  } catch {
    return false;
  }
}
