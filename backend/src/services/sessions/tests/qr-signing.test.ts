import { generateKeyPairSync, verify } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getQrSigningPublicKeys,
  issueQrToken,
} from '../models/qr-signing';

function decodeJson(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

describe('EdDSA QR token signing', () => {
  let publicKey: ReturnType<typeof generateKeyPairSync>['publicKey'];

  beforeEach(() => {
    const pair = generateKeyPairSync('ed25519');
    publicKey = pair.publicKey;
    vi.stubEnv('QR_SIGNING_KEY_ID', 'qr-key-2026-01');
    vi.stubEnv(
      'QR_SIGNING_PRIVATE_KEY',
      pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    );
    vi.stubEnv('QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON', '[]');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('issues a verifiable JWS with a unique ID and a 20-second server-time expiry', () => {
    const now = 1_800_000_000_000;
    const issued = issueQrToken('12', now);
    const [encodedHeader, encodedPayload, encodedSignature] = issued.token.split('.');
    const header = decodeJson(encodedHeader);
    const payload = decodeJson(encodedPayload);

    expect(header).toEqual({ alg: 'EdDSA', typ: 'JWT', kid: 'qr-key-2026-01' });
    expect(payload).toMatchObject({
      iss: 'powercode-attendance-api',
      aud: 'powercode-attendance',
      sub: '12',
      jti: issued.token_id,
      iat: 1_800_000_000,
      exp: 1_800_000_020,
    });
    expect(issued.expires_in).toBe(20);
    expect(issued.expires_at).toBe('2027-01-15T08:00:20.000Z');
    expect(
      verify(
        null,
        Buffer.from(`${encodedHeader}.${encodedPayload}`),
        publicKey,
        Buffer.from(encodedSignature, 'base64url'),
      ),
    ).toBe(true);
    expect(issueQrToken('12', now).token_id).not.toBe(issued.token_id);
  });

  it('publishes the active key as a public Ed25519 JWK', () => {
    expect(getQrSigningPublicKeys()).toEqual([
      expect.objectContaining({
        kid: 'qr-key-2026-01',
        kty: 'OKP',
        crv: 'Ed25519',
        alg: 'EdDSA',
        use: 'sig',
      }),
    ]);
    expect(getQrSigningPublicKeys()[0]).not.toHaveProperty('d');
  });

  it('keeps an explicitly configured previous public key available for verification', () => {
    const previousPair = generateKeyPairSync('ed25519');
    vi.stubEnv(
      'QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON',
      JSON.stringify([
        {
          kid: 'qr-key-2025-12',
          public_key_pem: previousPair.publicKey
            .export({ format: 'pem', type: 'spki' })
            .toString(),
        },
      ]),
    );

    expect(getQrSigningPublicKeys().map(({ kid }) => kid)).toEqual([
      'qr-key-2026-01',
      'qr-key-2025-12',
    ]);
  });

  it('fails closed when the private signing key is not configured', () => {
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', '');

    expect(() => issueQrToken('12')).toThrow('QR signing configuration is missing or invalid.');
  });
});
