import { createSign, generateKeyPairSync, type KeyObject } from 'node:crypto';
import * as cbor from 'cbor';

function length(value: number): Buffer {
  if (value < 128) return Buffer.from([value]);
  const bytes: number[] = [];
  let remainder = value;
  while (remainder > 0) {
    bytes.unshift(remainder & 0xff);
    remainder = Math.floor(remainder / 256);
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag: Buffer | number, value: Buffer): Buffer {
  return Buffer.concat([
    typeof tag === 'number' ? Buffer.from([tag]) : tag,
    length(value.length),
    value,
  ]);
}

function base128(value: bigint): Buffer {
  const bytes = [Number(value & 0x7fn)];
  let remaining = value >> 7n;
  while (remaining > 0n) {
    bytes.unshift(Number(remaining & 0x7fn) | 0x80);
    remaining >>= 7n;
  }
  return Buffer.from(bytes);
}

function oid(value: string): Buffer {
  const parts = value.split('.').map((part) => BigInt(part));
  const encoded = [
    base128(parts[0] * 40n + parts[1]),
    ...parts.slice(2).map(base128),
  ];
  return tlv(0x06, Buffer.concat(encoded));
}

function integer(value: number, tag = 0x02): Buffer {
  let bytes = value === 0 ? [0] : [];
  let remaining = value;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining = Math.floor(remaining / 256);
  }
  if ((bytes[0] & 0x80) !== 0) bytes.unshift(0);
  return tlv(tag, Buffer.from(bytes));
}

function sequence(...values: Buffer[]): Buffer {
  return tlv(0x30, Buffer.concat(values));
}

function set(...values: Buffer[]): Buffer {
  return tlv(0x31, Buffer.concat(values));
}

function octet(value: Buffer): Buffer {
  return tlv(0x04, value);
}

function explicit(tagNumber: number, value: Buffer): Buffer {
  const tagParts = [0xbf];
  const encodedTag = [tagNumber & 0x7f];
  let remaining = Math.floor(tagNumber / 128);
  while (remaining > 0) {
    encodedTag.unshift((remaining & 0x7f) | 0x80);
    remaining = Math.floor(remaining / 128);
  }
  if (encodedTag.length > 1) encodedTag[encodedTag.length - 1] &= 0x7f;
  tagParts.push(...encodedTag);
  return tlv(Buffer.from(tagParts), value);
}

function name(commonName: string): Buffer {
  return sequence(
    set(sequence(oid('2.5.4.3'), tlv(0x0c, Buffer.from(commonName, 'utf8')))),
  );
}

const ECDSA_SHA256 = sequence(oid('1.2.840.10045.4.3.2'));

function extension(identifier: string, value: Buffer): Buffer {
  return sequence(oid(identifier), octet(value));
}

function createCertificate(input: {
  subject: Buffer;
  issuer: Buffer;
  subjectPublicKeyInfo: Buffer;
  signingKey: KeyObject;
  serial: number;
  extensions: Buffer[];
  notBefore?: string;
  notAfter?: string;
}): Buffer {
  const tbsCertificate = sequence(
    explicit(0, integer(2)),
    integer(input.serial),
    ECDSA_SHA256,
    input.issuer,
    sequence(
      tlv(
        0x18,
        Buffer.from(input.notBefore ?? '20200101000000Z', 'ascii'),
      ),
      tlv(
        0x18,
        Buffer.from(input.notAfter ?? '20400101000000Z', 'ascii'),
      ),
    ),
    input.subject,
    input.subjectPublicKeyInfo,
    explicit(3, sequence(...input.extensions)),
  );
  const signer = createSign('SHA256');
  signer.update(tbsCertificate);
  signer.end();
  const signature = signer.sign(input.signingKey);
  return sequence(tbsCertificate, ECDSA_SHA256, tlv(0x03, Buffer.concat([Buffer.from([0]), signature])));
}

export function createTestRoot() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const rootName = name('PowerCode attestation test root');
  const basicConstraints = sequence(tlv(0x01, Buffer.from([0xff])));
  const certificate = createCertificate({
    subject: rootName,
    issuer: rootName,
    subjectPublicKeyInfo: pair.publicKey.export({
      format: 'der',
      type: 'spki',
    }),
    signingKey: pair.privateKey,
    serial: 1,
    extensions: [extension('2.5.29.19', basicConstraints)],
  });
  const pem = `-----BEGIN CERTIFICATE-----\n${certificate
    .toString('base64')
    .match(/.{1,64}/g)
    ?.join('\n')}\n-----END CERTIFICATE-----`;
  return { pair, name: rootName, certificate, pem };
}

export function createSignedTestCertificate(input: {
  root: ReturnType<typeof createTestRoot>;
  publicKeyDer: Buffer;
  serial: number;
  extensions: Buffer[];
  notBefore?: string;
  notAfter?: string;
}): Buffer {
  const subject = name(`PowerCode attestation test leaf ${input.serial}`);
  return createCertificate({
    subject,
    issuer: input.root.name,
    subjectPublicKeyInfo: input.publicKeyDer,
    signingKey: input.root.pair.privateKey,
    serial: input.serial,
    extensions: input.extensions,
    notBefore: input.notBefore,
    notAfter: input.notAfter,
  });
}

export function makeAndroidKeyDescription(input: {
  challenge: Buffer;
  packageName: string;
  signerDigest: Buffer;
  attestationSecurityLevel?: number;
  keymasterSecurityLevel?: number;
}): Buffer {
  const applicationId = sequence(
    set(sequence(octet(Buffer.from(input.packageName, 'utf8')), integer(1))),
    set(octet(input.signerDigest)),
  );
  const softwareEnforced = sequence(explicit(709, octet(applicationId)));
  const verifiedBoot = sequence(
    octet(Buffer.alloc(32, 1)),
    tlv(0x01, Buffer.from([0xff])),
    integer(0, 0x0a),
    octet(Buffer.alloc(32, 2)),
  );
  const hardwareEnforced = sequence(
    explicit(1, set(integer(2))),
    explicit(2, integer(3)),
    explicit(3, integer(256)),
    explicit(5, set(integer(4))),
    explicit(10, integer(1)),
    explicit(504, integer(2)),
    explicit(702, integer(0)),
    explicit(704, verifiedBoot),
  );
  return sequence(
    integer(3),
    integer(input.attestationSecurityLevel ?? 1, 0x0a),
    integer(4),
    integer(input.keymasterSecurityLevel ?? 1, 0x0a),
    octet(input.challenge),
    octet(Buffer.alloc(0)),
    softwareEnforced,
    hardwareEnforced,
  );
}

export function makeAndroidKeyAttestationExtension(
  keyDescription: Buffer,
): Buffer {
  return extension('1.3.6.1.4.1.11129.2.1.17', keyDescription);
}

export function encodeAttestationObject(value: unknown): string {
  return cbor.encode(value).toString('base64url');
}

export function hash(value: Buffer): Buffer {
  return require('node:crypto').createHash('sha256').update(value).digest() as Buffer;
}

export function encodeAndroidCertificateChain(chain: Buffer[]): string {
  return Buffer.from(
    JSON.stringify({
      certificate_chain: chain.map((certificate) =>
        certificate.toString('base64'),
      ),
    }),
    'utf8',
  ).toString('base64url');
}

export function appAttestCosePublicKey(publicKey: KeyObject): {
  coseKey: Buffer;
  keyId: Buffer;
} {
  const jwk = publicKey.export({ format: 'jwk' });
  if (!jwk.x || !jwk.y) throw new Error('Expected an EC public key.');
  const x = Buffer.from(jwk.x, 'base64url');
  const y = Buffer.from(jwk.y, 'base64url');
  const point = Buffer.concat([Buffer.from([0x04]), x, y]);
  return {
    coseKey: cbor.encode(
      new Map<number, number | Buffer>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, x],
        [-3, y],
      ]),
    ),
    keyId: hash(point),
  };
}

export function testCertificateExtension(
  identifier: string,
  value: Buffer,
): Buffer {
  return extension(identifier, value);
}
