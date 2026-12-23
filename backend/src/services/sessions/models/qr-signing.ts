import {
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign as cryptoSign,
  type KeyObject,
} from 'node:crypto';

const QR_TOKEN_TTL_SECONDS = 20;
const QR_TOKEN_ISSUER = 'powercode-attendance-api';
const QR_TOKEN_AUDIENCE = 'powercode-attendance';
const KEY_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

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
