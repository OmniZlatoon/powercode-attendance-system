import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  deviceEnrollmentTranscript,
  verifyDeviceEnrollmentProof,
} from '../models/device-proof';

function createProofInput() {
  const challengeId = 'C3C6B96F-1969-4DFB-90CC-DEDBe185FF56';
  const challenge = Buffer.alloc(32, 0x2a).toString('base64url');
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' });
  const keyId = createHash('sha256').update(publicKey).digest('hex');
  const input = {
    challenge_id: challengeId,
    challenge,
    platform: 'ANDROID' as const,
    key_id: keyId,
    public_key_format: 'SPKI_DER_BASE64' as const,
    public_key: publicKey.toString('base64'),
    proof_signature: '',
  };
  input.proof_signature = sign(
    'sha256',
    deviceEnrollmentTranscript(input),
    pair.privateKey,
  ).toString('base64');
  return input;
}

describe('device enrollment proof-of-possession', () => {
  it('uses the canonical domain-separated UTF-8 transcript', () => {
    const transcript = deviceEnrollmentTranscript({
      challenge_id: 'C3C6B96F-1969-4DFB-90CC-DEDBe185FF56',
      challenge: 'A'.repeat(43),
      key_id: 'a'.repeat(64),
    });

    expect(transcript.toString('utf8')).toBe(
      [
        'powercode-attendance:device-enrollment:v1',
        'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        'A'.repeat(43),
        'a'.repeat(64),
      ].join('\n'),
    );
  });

  it('verifies possession of the submitted P-256 private key and rejects transcript changes', () => {
    const input = createProofInput();

    expect(verifyDeviceEnrollmentProof(input)).toBe(true);
    expect(
      verifyDeviceEnrollmentProof({
        ...input,
        challenge: 'B'.repeat(43),
      }),
    ).toBe(false);
  });
});
