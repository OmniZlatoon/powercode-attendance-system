import { createHash, createPublicKey } from 'node:crypto';
import { HttpError } from '../../../middleware/http-error';
import { decodeCanonicalBase64Url } from '../models/attestation-common';

export interface DeviceRegistrationInput {
  challenge_id: string;
  challenge: string;
  platform: 'ANDROID' | 'IOS';
  key_id: string;
  public_key_format: 'SPKI_DER_BASE64';
  public_key: string;
  proof_signature: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseDeviceRegistrationInput(value: unknown): DeviceRegistrationInput {
  const allowedFields = [
    'challenge_id',
    'challenge',
    'platform',
    'key_id',
    'public_key_format',
    'public_key',
    'proof_signature',
  ];
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !allowedFields.includes(key)) ||
    typeof value.challenge_id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value.challenge_id,
    ) ||
    typeof value.challenge !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value.challenge) ||
    (value.platform !== 'ANDROID' && value.platform !== 'IOS') ||
    typeof value.key_id !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.key_id) ||
    value.public_key_format !== 'SPKI_DER_BASE64' ||
    typeof value.public_key !== 'string' ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value.public_key,
    ) ||
    value.public_key.length < 1 ||
    value.public_key.length > 8192 ||
    typeof value.proof_signature !== 'string' ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value.proof_signature,
    ) ||
    value.proof_signature.length < 12 ||
    value.proof_signature.length > 128
  ) {
    throw new HttpError(
      400,
      'INVALID_DEVICE_REGISTRATION',
      'The device registration request is invalid.',
    );
  }

  let publicKey: ReturnType<typeof createPublicKey>;
  let publicKeyDer: Buffer;
  let challenge: Buffer;
  let proofSignature: Buffer;
  try {
    challenge = decodeCanonicalBase64Url(value.challenge);
    if (challenge.length !== 32) throw new Error('Invalid challenge length.');
    publicKeyDer = Buffer.from(value.public_key, 'base64');
    if (publicKeyDer.toString('base64') !== value.public_key) {
      throw new Error('Public key base64 is not canonical.');
    }
    publicKey = createPublicKey({
      key: publicKeyDer,
      format: 'der',
      type: 'spki',
    });
    proofSignature = Buffer.from(value.proof_signature, 'base64');
    if (proofSignature.toString('base64') !== value.proof_signature) {
      throw new Error('Proof signature base64 is not canonical.');
    }
  } catch {
    throw new HttpError(
      400,
      'INVALID_DEVICE_REGISTRATION',
      'The device registration request is invalid.',
    );
  }

  if (
    publicKey.asymmetricKeyType !== 'ec' ||
    publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
    createHash('sha256').update(publicKeyDer).digest('hex') !== value.key_id
  ) {
    throw new HttpError(
      400,
      'INVALID_DEVICE_REGISTRATION',
      'The device registration request is invalid.',
    );
  }

  return {
    challenge_id: value.challenge_id,
    challenge: value.challenge,
    platform: value.platform,
    key_id: value.key_id,
    public_key_format: value.public_key_format,
    public_key: value.public_key,
    proof_signature: proofSignature.toString('base64'),
  };
}
