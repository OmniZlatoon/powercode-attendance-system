import { createHash, X509Certificate } from 'node:crypto';
import * as asn1js from 'asn1js';
import {
  children,
  decodeCanonicalBase64,
  decodeDer,
  DeviceAttestationConfigurationError,
  DeviceAttestationInvalidError,
  explicitValue,
  findExplicit,
  integer,
  octets,
  parseCertificateChain,
  parseCertificatesFromPem,
  readCertificateExtensions,
  type VerifiedDeviceAttestation,
} from './attestation-common';

const ANDROID_KEY_ATTESTATION_OID = '1.3.6.1.4.1.11129.2.1.17';
const GOOGLE_STATUS_URL = 'https://android.googleapis.com/attestation/status';
const STATUS_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_STATUS_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_ATTESTATION_CHAIN_BYTES = 65_536;

interface AndroidAppConfig {
  packageName: string;
  signerSha256: Set<string>;
  minimumSecurityLevel: 'TEE' | 'STRONGBOX';
  trustRoots: X509Certificate[];
}

interface AndroidStatusList {
  fetchedAt: number;
  entries: Record<string, { status: string }>;
}

interface AndroidKeyDescription {
  attestationSecurityLevel: number;
  keymasterSecurityLevel: number;
  challenge: Buffer;
  softwareEnforced: asn1js.BaseBlock;
  hardwareEnforced: asn1js.BaseBlock;
}

let cachedStatusList: AndroidStatusList | undefined;

function parseAndroidConfiguration(): AndroidAppConfig {
  const packageName = process.env.ANDROID_ATTESTATION_PACKAGE_NAME?.trim();
  const signersRaw = process.env.ANDROID_ATTESTATION_SIGNER_SHA256S_JSON?.trim();
  const rootsRaw = process.env.ANDROID_ATTESTATION_ROOT_CERTS_JSON?.trim();
  const minimumSecurityLevel = process.env.ANDROID_ATTESTATION_MIN_SECURITY_LEVEL?.trim() || 'TEE';
  if (
    !packageName ||
    !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageName) ||
    !signersRaw ||
    !rootsRaw ||
    (minimumSecurityLevel !== 'TEE' && minimumSecurityLevel !== 'STRONGBOX')
  ) {
    throw new DeviceAttestationConfigurationError();
  }

  let signerValues: unknown;
  let rootValues: unknown;
  try {
    signerValues = JSON.parse(signersRaw);
    rootValues = JSON.parse(rootsRaw);
  } catch {
    throw new DeviceAttestationConfigurationError();
  }
  const signerFingerprints = Array.isArray(signerValues)
    ? signerValues.filter(
        (value): value is string =>
          typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value),
      )
    : [];
  const rootPems = Array.isArray(rootValues)
    ? rootValues.filter(
        (value): value is string =>
          typeof value === 'string' && value.includes('-----BEGIN CERTIFICATE-----'),
      )
    : [];
  if (
    signerFingerprints.length === 0 ||
    !Array.isArray(signerValues) ||
    signerFingerprints.length !== signerValues.length ||
    rootPems.length === 0 ||
    rootPems.length > 8 ||
    !Array.isArray(rootValues) ||
    rootPems.length !== rootValues.length
  ) {
    throw new DeviceAttestationConfigurationError();
  }

  return {
    packageName,
    signerSha256: new Set(
      signerFingerprints.map((value) => value.toLowerCase()),
    ),
    minimumSecurityLevel,
    trustRoots: rootPems.flatMap((pem) => parseCertificatesFromPem(pem)),
  };
}

function base64UrlToJson(value: string): unknown {
  const data = Buffer.from(value, 'base64url');
  if (data.toString('base64url') !== value) {
    throw new DeviceAttestationInvalidError();
  }
  try {
    return JSON.parse(data.toString('utf8'));
  } catch {
    throw new DeviceAttestationInvalidError();
  }
}

function parseAttestationChain(value: string): Buffer[] {
  const decoded = base64UrlToJson(value);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    Array.isArray(decoded) ||
    !('certificate_chain' in decoded) ||
    !Array.isArray(decoded.certificate_chain) ||
    decoded.certificate_chain.length < 2 ||
    decoded.certificate_chain.length > 8 ||
    decoded.certificate_chain.some(
      (certificate) =>
        typeof certificate !== 'string' ||
        certificate.length > 16_384 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          certificate,
        ),
    )
  ) {
    throw new DeviceAttestationInvalidError();
  }

  const chain = decoded.certificate_chain.map((certificate) =>
    decodeCanonicalBase64(certificate as string),
  );
  if (
    chain.reduce((total, certificate) => total + certificate.length, 0) >
    MAX_ATTESTATION_CHAIN_BYTES
  ) {
    throw new DeviceAttestationInvalidError();
  }
  return chain;
}

function asn1IntegerList(value: asn1js.BaseBlock): number[] {
  return children(value).map(integer);
}

function authorizationInteger(
  authorizationList: asn1js.BaseBlock,
  tagNumber: number,
): number | undefined {
  const tag = findExplicit(authorizationList, tagNumber);
  return tag ? integer(explicitValue(tag, tagNumber)) : undefined;
}

function authorizationIntegerList(
  authorizationList: asn1js.BaseBlock,
  tagNumber: number,
): number[] | undefined {
  const tag = findExplicit(authorizationList, tagNumber);
  return tag ? asn1IntegerList(explicitValue(tag, tagNumber)) : undefined;
}

function parseKeyDescription(value: Buffer): AndroidKeyDescription {
  const fields = children(decodeDer(value));
  if (fields.length !== 8) throw new DeviceAttestationInvalidError();
  return {
    attestationSecurityLevel: integer(fields[1]),
    keymasterSecurityLevel: integer(fields[3]),
    challenge: octets(fields[4]),
    softwareEnforced: fields[6],
    hardwareEnforced: fields[7],
  };
}

function parseAppIdentity(value: Buffer): {
  packageNames: Set<string>;
  signerDigests: Set<string>;
} {
  const fields = children(decodeDer(value));
  if (fields.length !== 2) throw new DeviceAttestationInvalidError();
  const packageNames = new Set<string>();
  for (const packageInfo of children(fields[0])) {
    const packageFields = children(packageInfo);
    if (packageFields.length !== 2) throw new DeviceAttestationInvalidError();
    packageNames.add(octets(packageFields[0]).toString('utf8'));
    integer(packageFields[1]);
  }

  const signerDigests = new Set<string>();
  for (const digest of children(fields[1])) {
    const bytes = octets(digest);
    if (bytes.length !== 32) throw new DeviceAttestationInvalidError();
    signerDigests.add(bytes.toString('hex'));
  }
  return { packageNames, signerDigests };
}

function assertAndroidKeyProperties(
  description: AndroidKeyDescription,
  expectedChallenge: Buffer,
  expectedPublicKeyDer: Buffer,
  expectedKeyId: string,
  appConfig: AndroidAppConfig,
): 'TEE' | 'STRONGBOX' {
  if (
    !description.challenge.equals(expectedChallenge) ||
    ![1, 2].includes(description.attestationSecurityLevel) ||
    ![1, 2].includes(description.keymasterSecurityLevel)
  ) {
    throw new DeviceAttestationInvalidError();
  }

  const securityLevel =
    description.attestationSecurityLevel === 2 &&
    description.keymasterSecurityLevel === 2
      ? 'STRONGBOX'
      : 'TEE';
  if (appConfig.minimumSecurityLevel === 'STRONGBOX' && securityLevel !== 'STRONGBOX') {
    throw new DeviceAttestationInvalidError();
  }

  const hardware = description.hardwareEnforced;
  const algorithm = authorizationInteger(hardware, 2);
  const keySize = authorizationInteger(hardware, 3);
  const curve = authorizationInteger(hardware, 10);
  const origin = authorizationInteger(hardware, 702);
  const purposes = authorizationIntegerList(hardware, 1);
  const digests = authorizationIntegerList(hardware, 5);
  const userAuthType = authorizationInteger(hardware, 504);
  const authTimeout = authorizationInteger(hardware, 505);
  const rootOfTrustTag = findExplicit(hardware, 704);
  const noAuthRequired =
    findExplicit(hardware, 503) ??
    findExplicit(description.softwareEnforced, 503);
  const appIdTag = findExplicit(description.softwareEnforced, 709);

  if (
    algorithm !== 3 ||
    keySize !== 256 ||
    curve !== 1 ||
    origin !== 0 ||
    !purposes?.includes(2) ||
    !digests?.includes(4) ||
    userAuthType !== 2 ||
    (authTimeout !== undefined && authTimeout !== 0) ||
    noAuthRequired !== undefined ||
    findExplicit(hardware, 709) !== undefined ||
    !rootOfTrustTag ||
    !appIdTag
  ) {
    throw new DeviceAttestationInvalidError();
  }

  const rootFields = children(explicitValue(rootOfTrustTag, 704));
  if (
    rootFields.length < 3 ||
    !(rootFields[1] instanceof asn1js.Boolean) ||
    rootFields[1].valueBlock.value !== true ||
    integer(rootFields[2]) !== 0
  ) {
    throw new DeviceAttestationInvalidError();
  }

  const appId = parseAppIdentity(octets(explicitValue(appIdTag, 709)));
  if (
    appId.packageNames.size !== 1 ||
    !appId.packageNames.has(appConfig.packageName) ||
    appId.signerDigests.size === 0 ||
    ![...appId.signerDigests].every((digest) => appConfig.signerSha256.has(digest))
  ) {
    throw new DeviceAttestationInvalidError();
  }

  if (
    createHash('sha256').update(expectedPublicKeyDer).digest('hex') !==
    expectedKeyId
  ) {
    throw new DeviceAttestationInvalidError();
  }
  return securityLevel;
}

function parseStatusEntries(value: unknown): Record<string, { status: string }> {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('entries' in value) ||
    typeof value.entries !== 'object' ||
    value.entries === null ||
    Array.isArray(value.entries)
  ) {
    throw new DeviceAttestationConfigurationError();
  }

  const entries: Record<string, { status: string }> = {};
  for (const [serial, entry] of Object.entries(value.entries)) {
    if (
      !/^(?:[a-f0-9]{1,64}|\d{1,20})$/i.test(serial) ||
      typeof entry !== 'object' ||
      entry === null ||
      !('status' in entry) ||
      typeof entry.status !== 'string'
    ) {
      throw new DeviceAttestationConfigurationError();
    }
    entries[serial.toLowerCase()] = { status: entry.status.toUpperCase() };
  }
  return entries;
}

async function readStatusResponse(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_STATUS_RESPONSE_BYTES) {
    throw new DeviceAttestationConfigurationError();
  }
  const reader = response.body?.getReader();
  if (!reader) throw new DeviceAttestationConfigurationError();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_STATUS_RESPONSE_BYTES) {
      await reader.cancel();
      throw new DeviceAttestationConfigurationError();
    }
    chunks.push(value);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(
    Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
  );
}

async function getAndroidStatusList(): Promise<AndroidStatusList> {
  if (
    cachedStatusList &&
    Date.now() - cachedStatusList.fetchedAt < STATUS_CACHE_TTL_MS
  ) {
    return cachedStatusList;
  }

  const cachedFallback = (): AndroidStatusList => {
    if (
      cachedStatusList &&
      Date.now() - cachedStatusList.fetchedAt < STATUS_CACHE_TTL_MS * 2
    ) {
      return cachedStatusList;
    }
    throw new DeviceAttestationConfigurationError();
  };

  let response: Response;
  try {
    response = await fetch(GOOGLE_STATUS_URL, {
      signal: AbortSignal.timeout(3_000),
      headers: { Accept: 'application/json' },
    });
  } catch {
    return cachedFallback();
  }
  if (!response.ok) return cachedFallback();
  let body: string;
  try {
    body = await readStatusResponse(response);
  } catch (error) {
    if (error instanceof DeviceAttestationConfigurationError) throw error;
    return cachedFallback();
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(body) as unknown;
  } catch {
    throw new DeviceAttestationConfigurationError();
  }
  cachedStatusList = {
    fetchedAt: Date.now(),
    entries: parseStatusEntries(decoded),
  };
  return cachedStatusList;
}

function serialStatusKeys(certificate: X509Certificate): string[] {
  const hex = certificate.serialNumber.replace(/^0+/, '').toLowerCase() || '0';
  return [hex, BigInt(`0x${hex}`).toString(10)];
}

export async function verifyAndroidKeyAttestation(input: {
  challenge: Buffer;
  keyId: string;
  publicKeyDer: Buffer;
  attestationObject: string;
}): Promise<VerifiedDeviceAttestation> {
  let verificationStage = 'configuration';
  try {
    const configuration = parseAndroidConfiguration();
    verificationStage = 'attestation-object';
    const certificateDer = parseAttestationChain(input.attestationObject);
    verificationStage = 'certificate-chain';
    const chain = parseCertificateChain(certificateDer, configuration.trustRoots);
    const leaf = chain[0];
    verificationStage = 'public-key';
    if (
      leaf.publicKey.asymmetricKeyType !== 'ec' ||
      !Buffer.from(leaf.publicKey.export({ format: 'der', type: 'spki' })).equals(input.publicKeyDer)
    ) {
      throw new DeviceAttestationInvalidError();
    }

    verificationStage = 'attestation-extension';
    const attestationCertificate = [...chain].reverse().find((certificate) =>
      readCertificateExtensions(certificate.raw).has(ANDROID_KEY_ATTESTATION_OID),
    );
    if (!attestationCertificate) throw new DeviceAttestationInvalidError();
    const attestationExtensions = readCertificateExtensions(attestationCertificate.raw);
    if (
      !Buffer.from(
        attestationCertificate.publicKey.export({ format: 'der', type: 'spki' }),
      ).equals(input.publicKeyDer)
    ) {
      throw new DeviceAttestationInvalidError();
    }
    const descriptionDer = attestationExtensions.get(ANDROID_KEY_ATTESTATION_OID);
    if (!descriptionDer) throw new DeviceAttestationInvalidError();
    verificationStage = 'key-description';
    const description = parseKeyDescription(descriptionDer);
    verificationStage = 'key-properties';
    const securityLevel = assertAndroidKeyProperties(
      description,
      input.challenge,
      input.publicKeyDer,
      input.keyId,
      configuration,
    );

    verificationStage = 'status-list';
    const statusList = await getAndroidStatusList();
    verificationStage = 'certificate-status';
    for (const certificate of chain) {
      if (
        serialStatusKeys(certificate).some((serial) => {
          const status = statusList.entries[serial]?.status;
          return status !== undefined && status !== 'VALID' && status !== 'GOOD';
        })
      ) {
        throw new DeviceAttestationInvalidError();
      }
    }

    return {
      security_level: securityLevel,
      attestation_key_id: null,
      attestation_public_key_pem: null,
      evidence_sha256: createHash('sha256')
        .update(input.attestationObject)
        .digest(),
    };
  } catch (error) {
    if (error instanceof DeviceAttestationInvalidError) {
      throw new DeviceAttestationInvalidError(
        error.diagnosticCode ??
          `ANDROID_${verificationStage.toUpperCase().replace(/-/g, '_')}_INVALID`,
        error.diagnosticMetadata,
      );
    }
    throw error;
  }
}

export function resetAndroidAttestationStatusCacheForTests(): void {
  cachedStatusList = undefined;
}
