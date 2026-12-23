import { verifyAndroidKeyAttestation } from './android-attestation';
import { verifyAppleAppAttest } from './apple-app-attest';
import {
  decodeCanonicalBase64Url,
  DeviceAttestationInvalidError,
  type VerifiedDeviceAttestation,
} from './attestation-common';

export interface DeviceAttestationInput {
  challenge: string;
  platform: 'ANDROID' | 'IOS';
  key_id: string;
  public_key: string;
  attestation_key_id?: string;
  attestation_object: string;
}

export async function verifyDeviceAttestation(
  input: DeviceAttestationInput,
): Promise<VerifiedDeviceAttestation> {
  const challenge = decodeCanonicalBase64Url(input.challenge);
  if (challenge.length !== 32) throw new DeviceAttestationInvalidError();
  const publicKeyDer = Buffer.from(input.public_key, 'base64');

  if (input.platform === 'ANDROID') {
    return verifyAndroidKeyAttestation({
      challenge,
      keyId: input.key_id,
      publicKeyDer,
      attestationObject: input.attestation_object,
    });
  }

  if (!input.attestation_key_id) throw new DeviceAttestationInvalidError();
  return verifyAppleAppAttest({
    challenge,
    keyId: input.key_id,
    publicKeyDer,
    attestationKeyId: input.attestation_key_id,
    attestationObject: input.attestation_object,
  });
}
