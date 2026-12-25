import {
  ApiClientError,
  createDeviceEnrollmentChallenge,
  registerBiometricDevice,
} from './api';
import {
  activateDeviceKey,
  registerDevice,
} from '../native/biometricAttendance';
import { registerDeviceForCurrentPlatform } from './device-enrollment';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('./api', () => ({
  ApiClientError: class MockApiClientError extends Error {
    code: string;

    constructor(_status: number, code: string, message: string) {
      super(message);
      this.code = code;
    }
  },
  createDeviceEnrollmentChallenge: jest.fn(),
  registerBiometricDevice: jest.fn(),
}));

jest.mock('../native/biometricAttendance', () => ({
  activateDeviceKey: jest.fn(),
  registerDevice: jest.fn(),
}));

const createChallenge = jest.mocked(createDeviceEnrollmentChallenge);
const registerKey = jest.mocked(registerDevice);
const registerWithServer = jest.mocked(registerBiometricDevice);
const activateKey = jest.mocked(activateDeviceKey);

beforeEach(() => {
  jest.clearAllMocks();
  createChallenge.mockResolvedValue({
    challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    challenge: 'A'.repeat(43),
    expires_at: '2026-01-01T00:05:00.000Z',
  });
  registerKey.mockResolvedValue({
    algorithm: 'ECDSA_P256',
    keyId: 'a'.repeat(64),
    publicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
    publicKeyFormat: 'SPKI_DER_BASE64',
    proofSignature: 'A'.repeat(96),
  });
  registerWithServer.mockResolvedValue({
    id: '31',
    platform: 'ANDROID',
    key_id: 'a'.repeat(64),
    status: 'ACTIVE',
  });
});

it('registers challenge-bound key proof before activating the pending alias', async () => {
  await registerDeviceForCurrentPlatform('student-token', 'LMUI-26-0001');

  expect(createChallenge).toHaveBeenCalledWith('student-token');
  expect(registerKey).toHaveBeenCalledWith(
    'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    'A'.repeat(43),
  );
  expect(registerWithServer).toHaveBeenCalledWith('student-token', {
    challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    challenge: 'A'.repeat(43),
    platform: 'ANDROID',
    key_id: 'a'.repeat(64),
    public_key_format: 'SPKI_DER_BASE64',
    public_key: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
    proof_signature: 'A'.repeat(96),
  });
  expect(activateKey.mock.invocationCallOrder[0]).toBeGreaterThan(
    registerWithServer.mock.invocationCallOrder[0],
  );
  expect(activateKey).toHaveBeenCalledWith(
    'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    'LMUI-26-0001',
  );
});

it('retries the same pending registration after a lost response', async () => {
  registerWithServer
    .mockRejectedValueOnce(new Error('Connection lost after request.'))
    .mockResolvedValueOnce({
      id: '31',
      platform: 'ANDROID',
      key_id: 'a'.repeat(64),
      status: 'ACTIVE',
    });

  await expect(
    registerDeviceForCurrentPlatform('student-token', 'LMUI-26-0001'),
  ).rejects.toThrow(
    'Connection lost after request.',
  );
  await expect(
    registerDeviceForCurrentPlatform('student-token', 'LMUI-26-0001'),
  ).resolves.toBeUndefined();

  expect(createChallenge).toHaveBeenCalledTimes(1);
  expect(registerKey).toHaveBeenCalledTimes(1);
  expect(registerWithServer).toHaveBeenCalledTimes(2);
  expect(activateKey).toHaveBeenCalledTimes(1);
});

it('leaves the key pending when server proof verification fails', async () => {
  registerWithServer.mockRejectedValue(
    new ApiClientError(
      422,
      'DEVICE_PROOF_INVALID',
      'The enrollment proof could not be verified.',
    ),
  );

  await expect(
    registerDeviceForCurrentPlatform('student-token', 'LMUI-26-0001'),
  ).rejects.toThrow(
    'The enrollment proof could not be verified.',
  );
  expect(activateKey).not.toHaveBeenCalled();
});
