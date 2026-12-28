import { Platform } from 'react-native';
import {
  createStudentBiometricLoginChallenge,
  loginStudentWithBiometrics,
  type StudentSession,
} from './api';
import {
  activateRegisteredDeviceKey,
  BiometricDeviceError,
  signBiometricLogin,
} from '../native/biometricAttendance';
import { loginStudentBiometrically } from './biometric-login';

jest.mock('./api', () => ({
  createStudentBiometricLoginChallenge: jest.fn(),
  loginStudentWithBiometrics: jest.fn(),
}));

jest.mock('../native/biometricAttendance', () => ({
  activateRegisteredDeviceKey: jest.fn(),
  BiometricDeviceError: class extends Error {
    code: string;

    constructor(code: string) {
      super(code);
      this.code = code;
    }
  },
  signBiometricLogin: jest.fn(),
}));

const createChallenge = jest.mocked(createStudentBiometricLoginChallenge);
const loginWithProof = jest.mocked(loginStudentWithBiometrics);
const signProof = jest.mocked(signBiometricLogin);
const activateKey = jest.mocked(activateRegisteredDeviceKey);
const session: StudentSession = {
  access_token: 'biometric-token',
  token_type: 'Bearer',
  expires_in: 900,
  student: {
    matricule_number: 'LMUI-26-0001',
    fullname: 'Student Example',
    email: 'student@example.edu',
    department_id: '4',
    department_name: 'Computer Science',
    level: 300,
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: 'android',
  });
  createChallenge.mockResolvedValue({
    challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    challenge: 'A'.repeat(43),
    expires_at: '2026-01-01T00:05:00.000Z',
  });
  signProof.mockResolvedValue({
    signature: 'A'.repeat(96),
    keyId: 'a'.repeat(64),
  });
  loginWithProof.mockResolvedValue(session);
  activateKey.mockResolvedValue(undefined);
});

it('uses the registered key to prove a challenge before requesting a session', async () => {
  await expect(loginStudentBiometrically(' lmUI-26-0001 ')).resolves.toEqual(
    session,
  );

  const transcript = [
    'powercode-attendance:student-biometric-login:v1',
    'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    'A'.repeat(43),
    'LMUI-26-0001',
  ].join('\n');
  expect(createChallenge).toHaveBeenCalledWith('LMUI-26-0001');
  expect(signProof).toHaveBeenCalledWith(transcript, 'LMUI-26-0001');
  expect(loginWithProof).toHaveBeenCalledWith({
    matricule_number: 'LMUI-26-0001',
    challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
    challenge: 'A'.repeat(43),
    proof_signature: 'A'.repeat(96),
  });
  expect(signProof.mock.invocationCallOrder[0]).toBeLessThan(
    loginWithProof.mock.invocationCallOrder[0],
  );
  expect(activateKey).toHaveBeenCalledWith('LMUI-26-0001', 'a'.repeat(64));
  expect(loginWithProof.mock.invocationCallOrder[0]).toBeLessThan(
    activateKey.mock.invocationCallOrder[0],
  );
});

it('requires a matricule before requesting a challenge', async () => {
  await expect(
    loginStudentBiometrically('student@example.edu'),
  ).rejects.toThrow('Enter your matricule number to use biometric sign-in.');
  expect(createChallenge).not.toHaveBeenCalled();
});

it('does not submit a session request when biometric signing fails', async () => {
  signProof.mockRejectedValue(
    new Error('Biometric confirmation was cancelled.'),
  );

  await expect(loginStudentBiometrically('LMUI-26-0001')).rejects.toThrow(
    'Biometric confirmation was cancelled.',
  );
  expect(loginWithProof).not.toHaveBeenCalled();
  expect(activateKey).not.toHaveBeenCalled();
});

it('retries one unavailable local key lookup with the same challenge', async () => {
  signProof
    .mockRejectedValueOnce(new BiometricDeviceError('KEY_NOT_AVAILABLE'))
    .mockResolvedValueOnce({
      signature: 'A'.repeat(96),
      keyId: 'a'.repeat(64),
    });

  await expect(loginStudentBiometrically('LMUI-26-0001')).resolves.toEqual(
    session,
  );

  expect(createChallenge).toHaveBeenCalledTimes(1);
  expect(signProof).toHaveBeenCalledTimes(2);
  expect(signProof.mock.calls[1]).toEqual(signProof.mock.calls[0]);
  expect(loginWithProof).toHaveBeenCalledTimes(1);
});

it('does not activate a local key when the server rejects its proof', async () => {
  loginWithProof.mockRejectedValue(new Error('Biometric proof was rejected.'));

  await expect(loginStudentBiometrically('LMUI-26-0001')).rejects.toThrow(
    'Biometric proof was rejected.',
  );
  expect(activateKey).not.toHaveBeenCalled();
});
