import {
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';

const QR_TOKEN_TTL_SECONDS = 20;
const QR_TOKEN_ISSUER = 'powercode-attendance-api';
const QR_TOKEN_AUDIENCE = 'powercode-attendance';
const KEY_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const MAX_QR_TOKEN_LENGTH = 2048;
const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface PublicSigningKey {
  kid: string;
  publicKey: KeyObject;
}

interface SigningConfiguration {
  activeKid: string;
  privateKey: KeyObject;
  publicKeys: PublicSigningKey[];
}

export interface IssuedQrToken {
  token: string;
  token_id: string;
  expires_at: string;
  expires_in: number;
}

export interface QrPublicJwk {
  kid: string;
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  alg: 'EdDSA';
  use: 'sig';
}

export class QrSigningConfigurationError extends Error {
  constructor() {
    super('QR signing configuration is missing or invalid.');
    this.name = 'QrSigningConfigurationError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePem(value: string): string {
  return value.replace(/\\n/g, '\n').trim();
}

function parseEd25519Key(pem: string, privateKey: boolean): KeyObject {
  const key = privateKey
    ? createPrivateKey(normalizePem(pem))
    : createPublicKey(normalizePem(pem));
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new QrSigningConfigurationError();
  }
  return key;
}

function loadSigningConfiguration(): SigningConfiguration {
  const activeKid = process.env.QR_SIGNING_KEY_ID?.trim();
  const privatePem = process.env.QR_SIGNING_PRIVATE_KEY;
  if (!activeKid || !KEY_ID_PATTERN.test(activeKid) || !privatePem?.trim()) {
    throw new QrSigningConfigurationError();
  }

  let privateKey: KeyObject;
  try {
    privateKey = parseEd25519Key(privatePem, true);
  } catch {
    throw new QrSigningConfigurationError();
  }

  const publicKeys: PublicSigningKey[] = [
    { kid: activeKid, publicKey: createPublicKey(privateKey) },
  ];
  const previousKeysRaw = process.env.QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON?.trim();
  if (previousKeysRaw) {
    let previousKeys: unknown;
    try {
      previousKeys = JSON.parse(previousKeysRaw);
    } catch {
      throw new QrSigningConfigurationError();
    }
    if (!Array.isArray(previousKeys) || previousKeys.length > 8) {
      throw new QrSigningConfigurationError();
    }

    for (const candidate of previousKeys) {
      if (
        !isRecord(candidate) ||
        Object.keys(candidate).some((key) => !['kid', 'public_key_pem'].includes(key)) ||
        typeof candidate.kid !== 'string' ||
        !KEY_ID_PATTERN.test(candidate.kid) ||
        typeof candidate.public_key_pem !== 'string' ||
        candidate.kid === activeKid ||
        publicKeys.some(({ kid }) => kid === candidate.kid)
      ) {
        throw new QrSigningConfigurationError();
      }

      try {
        publicKeys.push({
          kid: candidate.kid,
          publicKey: parseEd25519Key(candidate.public_key_pem, false),
        });
      } catch {
        throw new QrSigningConfigurationError();
      }
    }
  }

  return { activeKid, privateKey, publicKeys };
}

function encodeJson(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function toPublicJwk(key: PublicSigningKey): QrPublicJwk {
  const exported = key.publicKey.export({ format: 'jwk' });
  if (exported.kty !== 'OKP' || exported.crv !== 'Ed25519' || !exported.x) {
    throw new QrSigningConfigurationError();
  }
  return {
    kid: key.kid,
    kty: 'OKP',
    crv: 'Ed25519',
    x: exported.x,
    alg: 'EdDSA',
    use: 'sig',
  };
}

export function issueQrToken(
  sessionId: string,
  now = Date.now(),
): IssuedQrToken {
  const configuration = loadSigningConfiguration();
  const issuedAt = Math.floor(now / 1000);
  const expiresAt = issuedAt + QR_TOKEN_TTL_SECONDS;
  const tokenId = randomUUID();
  const encodedHeader = encodeJson({
    alg: 'EdDSA',
    typ: 'JWT',
    kid: configuration.activeKid,
  });
  const encodedPayload = encodeJson({
    iss: QR_TOKEN_ISSUER,
    aud: QR_TOKEN_AUDIENCE,
    sub: sessionId,
    jti: tokenId,
    iat: issuedAt,
    exp: expiresAt,
  });
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = cryptoSign(
    null,
    Buffer.from(signingInput),
    configuration.privateKey,
  ).toString('base64url');

  return {
    token: `${signingInput}.${signature}`,
    token_id: tokenId,
    expires_at: new Date(expiresAt * 1000).toISOString(),
    expires_in: QR_TOKEN_TTL_SECONDS,
  };
}

export function getQrSigningPublicKeys(): QrPublicJwk[] {
  return loadSigningConfiguration().publicKeys.map(toPublicJwk);
}

export type QrTokenFailureReason = 'MALFORMED' | 'INVALID_SIGNATURE' | 'EXPIRED';

export class QrTokenVerificationError extends Error {
  constructor(readonly reason: QrTokenFailureReason) {
    super(`The QR token failed verification: ${reason}.`);
    this.name = 'QrTokenVerificationError';
  }
}

export interface VerifiedQrToken {
  session_id: string;
  token_id: string;
  issued_at: Date;
  expires_at: Date;
}

function decodeJsonSegment(segment: string): unknown {
  if (!BASE64URL_SEGMENT.test(segment)) {
    throw new QrTokenVerificationError('MALFORMED');
  }
  const bytes = Buffer.from(segment, 'base64url');
  if (bytes.toString('base64url') !== segment) {
    throw new QrTokenVerificationError('MALFORMED');
  }
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new QrTokenVerificationError('MALFORMED');
  }
}

/**
 * Verifies a projected QR token against the configured EdDSA public keys and
 * the server clock. The student's phone clock is never consulted. Pass
 * `requireUnexpired: false` only for flows that judge timing by other
 * server-side evidence, such as offline sync windows.
 */
export function verifyQrToken(
  token: unknown,
  options: { now?: number; requireUnexpired?: boolean } = {},
): VerifiedQrToken {
  const now = options.now ?? Date.now();
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_QR_TOKEN_LENGTH) {
    throw new QrTokenVerificationError('MALFORMED');
  }
  const segments = token.split('.');
  if (segments.length !== 3) {
    throw new QrTokenVerificationError('MALFORMED');
  }
  const [encodedHeader, encodedPayload, encodedSignature] = segments;
  const header = decodeJsonSegment(encodedHeader);
  const payload = decodeJsonSegment(encodedPayload);
  if (
    !isRecord(header) ||
    header.alg !== 'EdDSA' ||
    header.typ !== 'JWT' ||
    typeof header.kid !== 'string' ||
    !KEY_ID_PATTERN.test(header.kid) ||
    !BASE64URL_SEGMENT.test(encodedSignature)
  ) {
    throw new QrTokenVerificationError('MALFORMED');
  }

  const signingKey = loadSigningConfiguration().publicKeys.find(
    ({ kid }) => kid === header.kid,
  );
  const signature = Buffer.from(encodedSignature, 'base64url');
  if (
    !signingKey ||
    signature.length !== 64 ||
    !cryptoVerify(
      null,
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      signingKey.publicKey,
      signature,
    )
  ) {
    throw new QrTokenVerificationError('INVALID_SIGNATURE');
  }

  if (
    !isRecord(payload) ||
    payload.iss !== QR_TOKEN_ISSUER ||
    payload.aud !== QR_TOKEN_AUDIENCE ||
    typeof payload.sub !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(payload.sub) ||
    typeof payload.jti !== 'string' ||
    !UUID_PATTERN.test(payload.jti) ||
    !Number.isSafeInteger(payload.iat) ||
    !Number.isSafeInteger(payload.exp)
  ) {
    throw new QrTokenVerificationError('MALFORMED');
  }
  const issuedAt = payload.iat as number;
  const expiresAt = payload.exp as number;
  const lifetime = expiresAt - issuedAt;
  if (lifetime < 15 || lifetime > 30) {
    throw new QrTokenVerificationError('MALFORMED');
  }
  if (options.requireUnexpired !== false && now >= expiresAt * 1000) {
    throw new QrTokenVerificationError('EXPIRED');
  }

  return {
    session_id: payload.sub,
    token_id: payload.jti,
    issued_at: new Date(issuedAt * 1000),
    expires_at: new Date(expiresAt * 1000),
  };
}
