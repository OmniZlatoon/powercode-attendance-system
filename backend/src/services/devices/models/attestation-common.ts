import { createHash, X509Certificate } from 'node:crypto';
import * as asn1js from 'asn1js';

export class DeviceAttestationConfigurationError extends Error {
  constructor() {
    super('Device attestation verification is not configured.');
    this.name = 'DeviceAttestationConfigurationError';
  }
}

export interface DeviceAttestationDiagnosticMetadata {
  certificateIndex?: number;
  certificateValidTo?: string;
  isPresentedChainTail?: boolean;
}

export class DeviceAttestationInvalidError extends Error {
  constructor(
    readonly diagnosticCode?: string,
    readonly diagnosticMetadata?: DeviceAttestationDiagnosticMetadata,
  ) {
    super('Device attestation evidence is invalid.');
    this.name = 'DeviceAttestationInvalidError';
  }
}

export interface VerifiedDeviceAttestation {
  security_level: 'TEE' | 'STRONGBOX' | 'APP_ATTEST_BOUND';
  attestation_key_id: string | null;
  attestation_public_key_pem: string | null;
  evidence_sha256: Buffer;
}

export function sha256(value: Buffer): Buffer {
  return createHash('sha256').update(value).digest();
}

export function decodeCanonicalBase64Url(value: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new DeviceAttestationInvalidError();
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.toString('base64url') !== value) {
    throw new DeviceAttestationInvalidError();
  }
  return decoded;
}

export function decodeCanonicalBase64(value: string): Buffer {
  if (
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  ) {
    throw new DeviceAttestationInvalidError();
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.toString('base64') !== value) {
    throw new DeviceAttestationInvalidError();
  }
  return decoded;
}

export function decodeDer(value: Buffer): asn1js.BaseBlock {
  try {
    const result = asn1js.fromBER(value);
    if (result.offset !== value.length || result.result.error) {
      throw new DeviceAttestationInvalidError();
    }
    return result.result;
  } catch {
    throw new DeviceAttestationInvalidError();
  }
}

export function children(value: asn1js.BaseBlock): asn1js.BaseBlock[] {
  if (!(value instanceof asn1js.Constructed)) {
    throw new DeviceAttestationInvalidError();
  }
  return value.valueBlock.value;
}

export function octets(value: asn1js.BaseBlock): Buffer {
  if (!(value instanceof asn1js.OctetString)) {
    throw new DeviceAttestationInvalidError();
  }
  return Buffer.from(value.valueBlock.valueHexView);
}

export function integer(value: asn1js.BaseBlock): number {
  if (!(value instanceof asn1js.Integer) && !(value instanceof asn1js.Enumerated)) {
    throw new DeviceAttestationInvalidError();
  }
  const decoded = value.valueBlock.valueDec;
  if (!Number.isSafeInteger(decoded)) throw new DeviceAttestationInvalidError();
  return decoded;
}

export function oid(value: asn1js.BaseBlock): string {
  if (!(value instanceof asn1js.ObjectIdentifier)) {
    throw new DeviceAttestationInvalidError();
  }
  return value.valueBlock.toString();
}

export function explicitValue(
  value: asn1js.BaseBlock,
  tagNumber: number,
): asn1js.BaseBlock {
  if (
    !(value instanceof asn1js.Constructed) ||
    value.idBlock.tagClass !== 3 ||
    value.idBlock.tagNumber !== tagNumber ||
    value.valueBlock.value.length !== 1
  ) {
    throw new DeviceAttestationInvalidError();
  }
  return value.valueBlock.value[0];
}

export function findExplicit(
  value: asn1js.BaseBlock,
  tagNumber: number,
): asn1js.BaseBlock | undefined {
  return children(value).find(
    (candidate) =>
      candidate.idBlock.tagClass === 3 &&
      candidate.idBlock.tagNumber === tagNumber,
  );
}

export function readCertificateExtensions(
  certificateDer: Buffer,
): Map<string, Buffer> {
  const certificate = children(decodeDer(certificateDer));
  if (certificate.length !== 3) throw new DeviceAttestationInvalidError();
  const tbsCertificate = children(certificate[0]);
  const extensionsWrapper = tbsCertificate.find(
    (field) => field.idBlock.tagClass === 3 && field.idBlock.tagNumber === 3,
  );
  if (!extensionsWrapper) return new Map();

  const wrapperValues = children(extensionsWrapper);
  if (wrapperValues.length !== 1) throw new DeviceAttestationInvalidError();
  const extensionSequence = wrapperValues[0];
  const extensions = new Map<string, Buffer>();
  for (const extension of children(extensionSequence)) {
    const fields = children(extension);
    if (fields.length < 2 || fields.length > 3) {
      throw new DeviceAttestationInvalidError();
    }
    const extensionOid = oid(fields[0]);
    const value = octets(fields[fields.length - 1]);
    if (extensions.has(extensionOid)) throw new DeviceAttestationInvalidError();
    extensions.set(extensionOid, value);
  }
  return extensions;
}

export function parseCertificatesFromPem(value: string): X509Certificate[] {
  const normalized = value.replace(/\\n/g, '\n').trim();
  if (!normalized) throw new DeviceAttestationConfigurationError();
  try {
    return [new X509Certificate(normalized)];
  } catch {
    throw new DeviceAttestationConfigurationError();
  }
}

export function parseCertificateChain(
  certificateDer: Buffer[],
  trustRoots: X509Certificate[],
): X509Certificate[] {
  if (
    certificateDer.length < 1 ||
    certificateDer.length > 8 ||
    trustRoots.length < 1
  ) {
    throw new DeviceAttestationInvalidError('ANDROID_CHAIN_INPUT_INVALID');
  }

  let chain: X509Certificate[];
  try {
    chain = certificateDer.map((certificate) => new X509Certificate(certificate));
  } catch {
    throw new DeviceAttestationInvalidError('ANDROID_CERTIFICATE_PARSE_FAILED');
  }

  const fingerprints = new Set<string>();
  for (const [certificateIndex, certificate] of chain.entries()) {
    if (fingerprints.has(certificate.fingerprint256)) {
      throw new DeviceAttestationInvalidError('ANDROID_CERTIFICATE_DUPLICATE');
    }
    if (Date.parse(certificate.validFrom) > Date.now()) {
      throw new DeviceAttestationInvalidError(
        'ANDROID_CERTIFICATE_NOT_YET_VALID',
      );
    }
    if (Date.parse(certificate.validTo) < Date.now()) {
      throw new DeviceAttestationInvalidError(
        'ANDROID_CERTIFICATE_EXPIRED',
        {
          certificateIndex,
          certificateValidTo: certificate.validTo,
          isPresentedChainTail: certificateIndex === chain.length - 1,
        },
      );
    }
    fingerprints.add(certificate.fingerprint256);
  }

  const trustedByFingerprint = new Map(
    trustRoots.map((root) => [root.fingerprint256, root]),
  );
  const last = chain[chain.length - 1];
  const includedRoot = trustedByFingerprint.get(last.fingerprint256);
  const root = includedRoot ?? trustRoots.find((candidate) => {
    try {
      return (
        Date.parse(candidate.validFrom) <= Date.now() &&
        Date.parse(candidate.validTo) >= Date.now() &&
        last.checkIssued(candidate) &&
        last.verify(candidate.publicKey)
      );
    } catch {
      return false;
    }
  });
  if (
    !root ||
    !root.ca ||
    Date.parse(root.validFrom) > Date.now() ||
    Date.parse(root.validTo) < Date.now()
  ) {
    throw new DeviceAttestationInvalidError('ANDROID_CHAIN_UNTRUSTED_ROOT');
  }
  if (!includedRoot) chain = [...chain, root];

  for (let index = 0; index < chain.length - 1; index += 1) {
    const certificate = chain[index];
    const issuer = chain[index + 1];
    let validSignature = false;
    try {
      validSignature =
        issuer.ca &&
        certificate.checkIssued(issuer) &&
        certificate.verify(issuer.publicKey);
    } catch {
      validSignature = false;
    }
    if (!validSignature) {
      throw new DeviceAttestationInvalidError('ANDROID_CHAIN_SIGNATURE_INVALID');
    }
  }
  try {
    if (!root.verify(root.publicKey)) {
      throw new DeviceAttestationInvalidError('ANDROID_ROOT_SIGNATURE_INVALID');
    }
  } catch {
    throw new DeviceAttestationInvalidError('ANDROID_ROOT_SIGNATURE_INVALID');
  }
  if (chain[0].ca) {
    throw new DeviceAttestationInvalidError('ANDROID_LEAF_CERTIFICATE_IS_CA');
  }
  return chain;
}

export function pemFromPublicKeyDer(publicKeyDer: Buffer): string {
  const base64 = publicKeyDer.toString('base64');
  const lines = base64.match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}
