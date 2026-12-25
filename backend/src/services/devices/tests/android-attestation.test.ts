import { createHash, generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetAndroidAttestationStatusCacheForTests,
  verifyAndroidKeyAttestation,
} from '../models/android-attestation';
import {
  createSignedTestCertificate,
  createTestRoot,
  encodeAndroidCertificateChain,
  makeAndroidKeyAttestationExtension,
  makeAndroidKeyDescription,
} from './attestation-fixtures';

const PACKAGE_NAME = 'com.powercode.attendance';

function createAttestation(validity?: { notBefore?: string; notAfter?: string }) {
  const root = createTestRoot();
  const keyPair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyDer = Buffer.from(
    keyPair.publicKey.export({ format: 'der', type: 'spki' }),
  );
  const challenge = Buffer.alloc(32, 0x14);
  const signerDigest = Buffer.alloc(32, 0x29);
  const keyId = createHash('sha256').update(publicKeyDer).digest('hex');
  const keyDescription = makeAndroidKeyDescription({
    challenge,
    packageName: PACKAGE_NAME,
    signerDigest,
  });
  const leaf = createSignedTestCertificate({
    root,
    publicKeyDer,
    serial: 42,
    extensions: [makeAndroidKeyAttestationExtension(keyDescription)],
    ...validity,
  });

  return {
    root,
    challenge,
    signerDigest,
    input: {
      challenge,
      keyId,
      publicKeyDer,
      attestationObject: encodeAndroidCertificateChain([
        leaf,
        root.certificate,
      ]),
    },
  };
}

function configureTrust(rootPem: string, signerDigest: Buffer) {
  vi.stubEnv('ANDROID_ATTESTATION_PACKAGE_NAME', PACKAGE_NAME);
  vi.stubEnv(
    'ANDROID_ATTESTATION_SIGNER_SHA256S_JSON',
    JSON.stringify([signerDigest.toString('hex')]),
  );
  vi.stubEnv(
    'ANDROID_ATTESTATION_ROOT_CERTS_JSON',
    JSON.stringify([rootPem]),
  );
  vi.stubEnv('ANDROID_ATTESTATION_MIN_SECURITY_LEVEL', 'TEE');
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(JSON.stringify({ entries: {} }), { status: 200 }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetAndroidAttestationStatusCacheForTests();
});

describe('Android key attestation verifier', () => {
  it('verifies a trusted chain and hardware-backed key properties', async () => {
    const attestation = createAttestation();
    configureTrust(attestation.root.pem, attestation.signerDigest);

    await expect(
      verifyAndroidKeyAttestation(attestation.input),
    ).resolves.toMatchObject({
      security_level: 'TEE',
      attestation_key_id: null,
    });
  });

  it('rejects a challenge that does not match the key-attestation extension', async () => {
    const attestation = createAttestation();
    configureTrust(attestation.root.pem, attestation.signerDigest);

    await expect(
      verifyAndroidKeyAttestation({
        ...attestation.input,
        challenge: Buffer.alloc(32, 0x15),
      }),
    ).rejects.toMatchObject({
      diagnosticCode: 'ANDROID_KEY_PROPERTIES_INVALID',
    });
  });

  it('rejects a package name that is not the configured application', async () => {
    const attestation = createAttestation();
    configureTrust(attestation.root.pem, attestation.signerDigest);
    vi.stubEnv('ANDROID_ATTESTATION_PACKAGE_NAME', 'com.example.untrusted');

    await expect(
      verifyAndroidKeyAttestation(attestation.input),
    ).rejects.toMatchObject({
      diagnosticCode: 'ANDROID_KEY_PROPERTIES_INVALID',
    });
  });

  it('rejects an app signer that is not in the local trust configuration', async () => {
    const attestation = createAttestation();
    configureTrust(attestation.root.pem, Buffer.alloc(32, 0x30));

    await expect(
      verifyAndroidKeyAttestation(attestation.input),
    ).rejects.toMatchObject({
      diagnosticCode: 'ANDROID_KEY_PROPERTIES_INVALID',
    });
  });

  it('rejects a certificate chain anchored by an untrusted root', async () => {
    const attestation = createAttestation();
    configureTrust(createTestRoot().pem, attestation.signerDigest);

    await expect(
      verifyAndroidKeyAttestation(attestation.input),
    ).rejects.toMatchObject({
      diagnosticCode: 'ANDROID_CHAIN_UNTRUSTED_ROOT',
    });
  });

  it('rejects an expired attestation certificate', async () => {
    const attestation = createAttestation({
      notBefore: '20190101000000Z',
      notAfter: '20200101000000Z',
    });
    configureTrust(attestation.root.pem, attestation.signerDigest);

    await expect(
      verifyAndroidKeyAttestation(attestation.input),
    ).rejects.toMatchObject({
      diagnosticCode: 'ANDROID_CERTIFICATE_EXPIRED',
      diagnosticMetadata: {
        certificateIndex: 0,
        isPresentedChainTail: false,
      },
    });
  });
});
