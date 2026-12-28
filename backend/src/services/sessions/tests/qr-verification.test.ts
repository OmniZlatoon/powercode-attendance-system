import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  issueQrToken,
  QrSigningConfigurationError,
  verifyQrToken,
} from '../models/qr-signing';

function pemPair() {
  const pair = generateKeyPairSync('ed25519');
  return {
    privatePem: pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    publicPem: pair.publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  };
}

function reason(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return (error as { reason?: string }).reason;
  }
  return undefined;
}

const now = 1_800_000_000_000;

describe('QR token verification', () => {
  beforeEach(() => {
    vi.stubEnv('QR_SIGNING_KEY_ID', 'qr-key-active');
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', pemPair().privatePem);
    vi.stubEnv('QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON', '[]');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns the session, token ID, and server timestamps of a valid token', () => {
    const issued = issueQrToken('12', now);

    expect(verifyQrToken(issued.token, { now: now + 5_000 })).toEqual({
      session_id: '12',
      token_id: issued.token_id,
      issued_at: new Date(now),
      expires_at: new Date(issued.expires_at),
    });
  });

  it('rejects a token at or after its server-signed expiry', () => {
    const issued = issueQrToken('12', now);

    expect(reason(() => verifyQrToken(issued.token, { now: now + 20_000 }))).toBe('EXPIRED');
    expect(
      verifyQrToken(issued.token, { now: now + 3_600_000, requireUnexpired: false }).session_id,
    ).toBe('12');
  });

  it('accepts tokens from a rotated-out key that is still published', () => {
    const previous = pemPair();
    vi.stubEnv('QR_SIGNING_KEY_ID', 'qr-key-old');
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', previous.privatePem);
    const issued = issueQrToken('12', now);

    vi.stubEnv('QR_SIGNING_KEY_ID', 'qr-key-new');
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', pemPair().privatePem);
    vi.stubEnv(
      'QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON',
      JSON.stringify([{ kid: 'qr-key-old', public_key_pem: previous.publicPem }]),
    );

    expect(verifyQrToken(issued.token, { now }).session_id).toBe('12');
  });

  it('rejects a token signed by a key the server does not publish', () => {
    const issued = issueQrToken('12', now);
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', pemPair().privatePem);

    expect(reason(() => verifyQrToken(issued.token, { now }))).toBe('INVALID_SIGNATURE');
  });

  it('rejects altered claims and a forged unsigned algorithm', () => {
    const [header, payload, signature] = issueQrToken('12', now).token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const altered = Buffer.from(JSON.stringify({ ...claims, exp: claims.exp + 3600 })).toString(
      'base64url',
    );
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT', kid: 'qr-key-active' })).toString(
      'base64url',
    );

    expect(reason(() => verifyQrToken(`${header}.${altered}.${signature}`, { now }))).toBe(
      'INVALID_SIGNATURE',
    );
    expect(reason(() => verifyQrToken(`${none}.${payload}.`, { now }))).toBe('MALFORMED');
  });

  it.each([
    ['a non-string', 42],
    ['an empty string', ''],
    ['two segments', 'a.b'],
    ['non-base64url characters', 'a+b.c.d'],
    ['an oversized token', 'a'.repeat(2049)],
  ])('rejects %s as malformed', (_label, token) => {
    expect(reason(() => verifyQrToken(token, { now }))).toBe('MALFORMED');
  });

  it('reports missing signing configuration separately from a bad token', () => {
    const issued = issueQrToken('12', now);
    vi.stubEnv('QR_SIGNING_PRIVATE_KEY', '');

    expect(() => verifyQrToken(issued.token, { now })).toThrow(QrSigningConfigurationError);
  });
});
