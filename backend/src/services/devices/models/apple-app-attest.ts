import { createPublicKey, X509Certificate } from 'node:crypto';
import { decodeAllSync } from 'cbor';
import * as asn1js from 'asn1js';
import {
  decodeCanonicalBase64Url,
  decodeDer,
  DeviceAttestationConfigurationError,
  DeviceAttestationInvalidError,
  parseCertificateChain,
  parseCertificatesFromPem,
  pemFromPublicKeyDer,
  readCertificateExtensions,
  sha256,
  type VerifiedDeviceAttestation,
} from './attestation-common';

const APPLE_APP_ATTEST_NONCE_OID = '1.2.840.113635.100.8.2';
const SPKI_P256_PREFIX = Buffer.from(
  '3059301306072a8648ce3d020106082a8648ce3d030107034200',
  'hex',
);
const MAX_APP_ATTEST_OBJECT_BYTES = 65_536;
const COSE_P256_PUBLIC_KEY_BYTES = 77;

interface AppleAppAttestConfiguration {
  appIdentifier: string;
  environment: 'development' | 'production';
  allowedBundleVersions: Set<string>;
  trustRoots: X509Certificate[];
}

function parseConfiguration(): AppleAppAttestConfiguration {
  const teamId = process.env.APPLE_APP_ATTEST_TEAM_ID?.trim();
  const bundleId = process.env.APPLE_APP_ATTEST_BUNDLE_ID?.trim();
  const environment = process.env.APPLE_APP_ATTEST_ENVIRONMENT?.trim();
  const rootPem = process.env.APPLE_APP_ATTEST_ROOT_CERT_PEM;
  const allowedVersionsRaw =
    process.env.APPLE_APP_ATTEST_ALLOWED_BUNDLE_VERSIONS_JSON?.trim();
  let allowedVersions: unknown;
  try {
    allowedVersions = allowedVersionsRaw ? JSON.parse(allowedVersionsRaw) : null;
  } catch {
    throw new DeviceAttestationConfigurationError();
  }
  const bundleVersions = Array.isArray(allowedVersions)
    ? allowedVersions.filter(
        (version): version is string =>
          typeof version === 'string' &&
          /^[A-Za-z0-9][A-Za-z0-9.+-]{0,127}$/.test(version),
      )
    : [];
  if (
    !teamId ||
    !/^[A-Z0-9]{10}$/.test(teamId) ||
    !bundleId ||
    !/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundleId) ||
    (environment !== 'development' && environment !== 'production') ||
    !rootPem?.trim() ||
    !Array.isArray(allowedVersions) ||
    bundleVersions.length === 0 ||
    bundleVersions.length > 32 ||
    bundleVersions.length !== allowedVersions.length
  ) {
    throw new DeviceAttestationConfigurationError();
  }
  return {
    appIdentifier: `${teamId}.${bundleId}`,
    environment,
    allowedBundleVersions: new Set(bundleVersions),
    trustRoots: parseCertificatesFromPem(rootPem),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value instanceof Map) {
    const record: Record<string, unknown> = Object.create(null) as Record<
      string,
      unknown
    >;
    for (const [key, entry] of value) {
      if (typeof key !== 'string') throw new DeviceAttestationInvalidError();
      record[key] = entry;
    }
    return record;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DeviceAttestationInvalidError();
  }
  return value as Record<string, unknown>;
}

function mapValue(value: unknown, key: number | string): unknown {
  if (!(value instanceof Map)) throw new DeviceAttestationInvalidError();
  return value.get(key);
}

function decodeCbor(value: Buffer): unknown {
  try {
    const decoded = decodeAllSync(value, {
      max_depth: 12,
      preferMap: true,
      preventDuplicateKeys: true,
    });
    if (decoded.length !== 1) throw new DeviceAttestationInvalidError();
    return decoded[0] as unknown;
  } catch {
    throw new DeviceAttestationInvalidError();
  }
}

function extensionOctetStrings(
  value: asn1js.BaseBlock,
  depth = 0,
): Buffer[] {
  if (depth > 8) throw new DeviceAttestationInvalidError();
  if (value instanceof asn1js.OctetString) {
    return [Buffer.from(value.valueBlock.valueHexView)];
  }
  if (!(value instanceof asn1js.Constructed)) return [];
  return value.valueBlock.value.flatMap((child) =>
    extensionOctetStrings(child, depth + 1),
  );
}

function parseAppleNonce(extensionDer: Buffer): Buffer {
  const octetValues = extensionOctetStrings(decodeDer(extensionDer)).filter(
    (value) => value.length === 32,
  );
  if (octetValues.length !== 1) throw new DeviceAttestationInvalidError();
  return octetValues[0];
}

function toSubjectPublicKeyInfo(coseKey: unknown): {
  der: Buffer;
  x: Buffer;
  y: Buffer;
} {
  const kty = mapValue(coseKey, 1);
  const algorithm = mapValue(coseKey, 3);
  const curve = mapValue(coseKey, -1);
  const x = mapValue(coseKey, -2);
  const y = mapValue(coseKey, -3);
  if (
    kty !== 2 ||
    algorithm !== -7 ||
    curve !== 1 ||
    !Buffer.isBuffer(x) ||
    !Buffer.isBuffer(y) ||
    x.length !== 32 ||
    y.length !== 32
  ) {
    throw new DeviceAttestationInvalidError();
  }
  const point = Buffer.concat([Buffer.from([0x04]), x, y]);
  const der = Buffer.concat([SPKI_P256_PREFIX, point]);
  try {
    createPublicKey({ key: der, format: 'der', type: 'spki' });
  } catch {
    throw new DeviceAttestationInvalidError();
  }
  return { der, x, y };
}

function parseAuthenticatorData(value: Buffer): {
  authenticatorData: Buffer;
  appAttestPublicKeyDer: Buffer;
  credentialId: Buffer;
  extensions: Map<unknown, unknown>;
} {
  if (
    value.length < 55 ||
    (value[32] & 0x40) === 0 ||
    (value[32] & 0x80) === 0
  ) {
    throw new DeviceAttestationInvalidError();
  }
  const credentialIdLength = value.readUInt16BE(53);
  const publicKeyOffset = 55 + credentialIdLength;
  if (
    credentialIdLength !== 32 ||
    value.readUInt32BE(33) !== 0 ||
    value.length <= publicKeyOffset ||
    value.length > MAX_APP_ATTEST_OBJECT_BYTES
  ) {
    throw new DeviceAttestationInvalidError();
  }
  const credentialId = value.subarray(55, publicKeyOffset);
  const publicKeyEnd = publicKeyOffset + COSE_P256_PUBLIC_KEY_BYTES;
  if (value.length <= publicKeyEnd) throw new DeviceAttestationInvalidError();
  const cosePublicKey = decodeCbor(value.subarray(publicKeyOffset, publicKeyEnd));
  const { der } = toSubjectPublicKeyInfo(cosePublicKey);
  const extensions = decodeCbor(value.subarray(publicKeyEnd));
  if (!(extensions instanceof Map) || extensions.size === 0) {
    throw new DeviceAttestationInvalidError();
  }
  return {
    authenticatorData: value,
    appAttestPublicKeyDer: der,
    credentialId,
    extensions,
  };
}

export async function verifyAppleAppAttest(input: {
  challenge: Buffer;
  keyId: string;
  publicKeyDer: Buffer;
  attestationKeyId: string;
  attestationObject: string;
}): Promise<VerifiedDeviceAttestation> {
  const configuration = parseConfiguration();
  const attestationBytes = decodeCanonicalBase64Url(input.attestationObject);
  if (attestationBytes.length > MAX_APP_ATTEST_OBJECT_BYTES) {
    throw new DeviceAttestationInvalidError();
  }

  const attestation = asRecord(decodeCbor(attestationBytes));
  if (attestation.fmt !== 'apple-appattest') {
    throw new DeviceAttestationInvalidError();
  }
  const statement = asRecord(attestation.attStmt);
  if (
    !Buffer.isBuffer(statement.receipt) ||
    statement.receipt.length === 0 ||
    statement.receipt.length > 16_384
  ) {
    throw new DeviceAttestationInvalidError();
  }
  if (!Array.isArray(statement.x5c) || statement.x5c.length < 2 || statement.x5c.length > 6) {
    throw new DeviceAttestationInvalidError();
  }
  const certificateDer = statement.x5c.map((certificate) => {
    if (!Buffer.isBuffer(certificate) || certificate.length > 16_384) {
      throw new DeviceAttestationInvalidError();
    }
    return certificate;
  });
  const chain = parseCertificateChain(certificateDer, configuration.trustRoots);

  if (!Buffer.isBuffer(attestation.authData)) {
    throw new DeviceAttestationInvalidError();
  }
  const parsedAuthData = parseAuthenticatorData(attestation.authData);
  const expectedAppIdHash = sha256(Buffer.from(configuration.appIdentifier, 'utf8'));
  if (!attestation.authData.subarray(0, 32).equals(expectedAppIdHash)) {
    throw new DeviceAttestationInvalidError();
  }

  const expectedAaguid =
    configuration.environment === 'production'
      ? Buffer.concat([Buffer.from('appattest', 'ascii'), Buffer.alloc(7)])
      : Buffer.from('appattestdevelop', 'ascii');
  if (!attestation.authData.subarray(37, 53).equals(expectedAaguid)) {
    throw new DeviceAttestationInvalidError();
  }
  const validationCategory = mapValue(
    parsedAuthData.extensions,
    'apple_validation_category_01',
  );
  const bundleVersion = mapValue(
    parsedAuthData.extensions,
    'apple_bundle_version_01',
  );
  const allowedCategories =
    configuration.environment === 'development' ? [3] : [2, 4, 5];
  if (
    typeof validationCategory !== 'number' ||
    !allowedCategories.includes(validationCategory) ||
    typeof bundleVersion !== 'string' ||
    !configuration.allowedBundleVersions.has(bundleVersion)
  ) {
    throw new DeviceAttestationInvalidError();
  }

  const appAttestKeyId = decodeCanonicalBase64Url(input.attestationKeyId);
  const appAttestPublicKey = createPublicKey({
    key: parsedAuthData.appAttestPublicKeyDer,
    format: 'der',
    type: 'spki',
  });
  if (
    !Buffer.from(
      chain[0].publicKey.export({ format: 'der', type: 'spki' }),
    ).equals(parsedAuthData.appAttestPublicKeyDer)
  ) {
    throw new DeviceAttestationInvalidError();
  }
  const exported = appAttestPublicKey.export({ format: 'jwk' });
  if (!exported.x || !exported.y) throw new DeviceAttestationInvalidError();
  const rawAppAttestPublicKey = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(exported.x, 'base64url'),
    Buffer.from(exported.y, 'base64url'),
  ]);
  if (
    !parsedAuthData.credentialId.equals(appAttestKeyId) ||
    !sha256(rawAppAttestPublicKey).equals(appAttestKeyId) ||
    sha256(input.publicKeyDer).toString('hex') !== input.keyId
  ) {
    throw new DeviceAttestationInvalidError();
  }

  const nonceExtension = readCertificateExtensions(chain[0].raw).get(
    APPLE_APP_ATTEST_NONCE_OID,
  );
  if (!nonceExtension) throw new DeviceAttestationInvalidError();
  const clientDataHash = sha256(
    Buffer.concat([
      Buffer.from('PowerCodeAttendance.DeviceEnrollment.v1\0', 'utf8'),
      input.challenge,
      sha256(input.publicKeyDer),
    ]),
  );
  const expectedNonce = sha256(
    Buffer.concat([attestation.authData, clientDataHash]),
  );
  if (!parseAppleNonce(nonceExtension).equals(expectedNonce)) {
    throw new DeviceAttestationInvalidError();
  }

  return {
    security_level: 'APP_ATTEST_BOUND',
    attestation_key_id: input.attestationKeyId,
    attestation_public_key_pem: pemFromPublicKeyDer(
      parsedAuthData.appAttestPublicKeyDer,
    ),
    evidence_sha256: sha256(attestationBytes),
  };
}
