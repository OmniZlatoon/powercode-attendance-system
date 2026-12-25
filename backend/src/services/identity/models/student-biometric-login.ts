import { createPublicKey, verify } from 'node:crypto';

export interface StudentBiometricLoginInput {
  matricule_number: string;
  challenge_id: string;
  challenge: string;
  proof_signature: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseStudentBiometricLoginInput(
  value: unknown,
): StudentBiometricLoginInput | null {
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (field) =>
        !['matricule_number', 'challenge_id', 'challenge', 'proof_signature'].includes(
          field,
        ),
    ) ||
    typeof value.matricule_number !== 'string' ||
    !/^LMUI-\d{2}-\d{4}$/i.test(value.matricule_number) ||
    typeof value.challenge_id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value.challenge_id,
    ) ||
    typeof value.challenge !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value.challenge) ||
    typeof value.proof_signature !== 'string' ||
    value.proof_signature.length < 12 ||
    value.proof_signature.length > 128 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value.proof_signature,
    )
  ) {
    return null;
  }

  const challengeBytes = Buffer.from(value.challenge, 'base64url');
  const signatureBytes = Buffer.from(value.proof_signature, 'base64');
  if (
    challengeBytes.length !== 32 ||
    challengeBytes.toString('base64url') !== value.challenge ||
    signatureBytes.toString('base64') !== value.proof_signature
  ) {
    return null;
  }

  return {
    matricule_number: value.matricule_number.toUpperCase(),
    challenge_id: value.challenge_id,
    challenge: value.challenge,
    proof_signature: value.proof_signature,
  };
}

export function studentBiometricLoginTranscript(
  input: Pick<
    StudentBiometricLoginInput,
    'matricule_number' | 'challenge_id' | 'challenge'
  >,
): Buffer {
  return Buffer.from(
    [
      'powercode-attendance:student-biometric-login:v1',
      input.challenge_id.toLowerCase(),
      input.challenge,
      input.matricule_number.toUpperCase(),
    ].join('\n'),
    'utf8',
  );
}

export function verifyStudentBiometricLoginProof(
  publicKeyPem: string,
  input: StudentBiometricLoginInput,
): boolean {
  const publicKey = createPublicKey(publicKeyPem);
  try {
    return verify(
      'sha256',
      studentBiometricLoginTranscript(input),
      publicKey,
      Buffer.from(input.proof_signature, 'base64'),
    );
  } catch {
    return false;
  }
}
