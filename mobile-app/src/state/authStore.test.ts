import * as Keychain from 'react-native-keychain';
import {
  getStudentProfile,
  loginStudent,
  type StudentProfile,
} from '../services/api';
import { loginStudentBiometrically } from '../services/biometric-login';
import { useAuthStore } from './authStore';

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'local-only' },
  STORAGE_TYPE: { AES_GCM_NO_AUTH: 'KeystoreAESGCM_NoAuth' },
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
}));

jest.mock('../services/api', () => ({
  ApiClientError: class ApiClientError extends Error {
    status: number;
    constructor(status: number) {
      super('API error');
      this.status = status;
    }
  },
  getStudentProfile: jest.fn(),
  loginStudent: jest.fn(),
}));

jest.mock('../services/biometric-login', () => ({
  loginStudentBiometrically: jest.fn(),
}));

const profile: StudentProfile = {
  matricule_number: 'LMUI-26-0001',
  fullname: 'Student Example',
  email: 'student@example.edu',
  department_id: '4',
  department_name: 'Computer Science',
  level: 300,
};

const getCredentials = jest.mocked(Keychain.getGenericPassword);
const setCredentials = jest.mocked(Keychain.setGenericPassword);
const resetCredentials = jest.mocked(Keychain.resetGenericPassword);
const getProfile = jest.mocked(getStudentProfile);
const login = jest.mocked(loginStudent);
const biometricLogin = jest.mocked(loginStudentBiometrically);

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({
    status: 'signedOut',
    accessToken: null,
    student: null,
    restoreError: null,
    matriculePrefill: '',
  });
});

describe('student auth state', () => {
  it('stores the access token in device-only secure storage before authenticating', async () => {
    login.mockResolvedValue({
      access_token: 'signed-token',
      token_type: 'Bearer',
      expires_in: 900,
      student: profile,
    });
    setCredentials.mockResolvedValue({
      service: 'com.powercode.attendance.student-session',
      storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });

    await useAuthStore.getState().signIn(profile.email, 'secret');

    expect(setCredentials).toHaveBeenCalledWith(
      profile.matricule_number,
      'signed-token',
      expect.objectContaining({
        service: 'com.powercode.attendance.student-session',
        accessible: 'local-only',
      }),
    );
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'signed-token',
      student: profile,
    });
  });

  it('persists an already authenticated session without making a second login request', async () => {
    const session = {
      access_token: 'enrollment-token',
      token_type: 'Bearer' as const,
      expires_in: 900,
      student: profile,
    };
    setCredentials.mockResolvedValue({
      service: 'com.powercode.attendance.student-session',
      storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });

    await useAuthStore.getState().signInWithSession(session);

    expect(login).not.toHaveBeenCalled();
    expect(setCredentials).toHaveBeenCalledWith(
      profile.matricule_number,
      'enrollment-token',
      expect.objectContaining({
        service: 'com.powercode.attendance.student-session',
        accessible: 'local-only',
      }),
    );
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'enrollment-token',
      student: profile,
    });
  });

  it('saves the biometric-authenticated session before setting authenticated state', async () => {
    biometricLogin.mockResolvedValue({
      access_token: 'biometric-token',
      token_type: 'Bearer',
      expires_in: 900,
      student: profile,
    });
    setCredentials.mockResolvedValue({
      service: 'com.powercode.attendance.student-session',
      storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });

    await useAuthStore
      .getState()
      .signInWithBiometrics(profile.matricule_number);

    expect(biometricLogin).toHaveBeenCalledWith(profile.matricule_number);
    expect(login).not.toHaveBeenCalled();
    expect(setCredentials).toHaveBeenCalledWith(
      profile.matricule_number,
      'biometric-token',
      expect.objectContaining({
        service: 'com.powercode.attendance.student-session',
        accessible: 'local-only',
      }),
    );
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'biometric-token',
      student: profile,
    });
  });

  it('does not authenticate if secure storage reports that the token was not saved', async () => {
    login.mockResolvedValue({
      access_token: 'signed-token',
      token_type: 'Bearer',
      expires_in: 900,
      student: profile,
    });
    setCredentials.mockResolvedValue(false);

    await expect(
      useAuthStore.getState().signIn(profile.email, 'secret'),
    ).rejects.toThrow('Secure sign-in storage is unavailable');
    expect(useAuthStore.getState()).toMatchObject({
      status: 'signedOut',
      accessToken: null,
      student: null,
    });
  });

  it('restores a saved session from the profile endpoint', async () => {
    getCredentials.mockResolvedValue({
      username: profile.matricule_number,
      password: 'saved-token',
      service: 'com.powercode.attendance.student-session',
      storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });
    getProfile.mockResolvedValue(profile);

    await useAuthStore.getState().restoreSession();

    expect(getProfile).toHaveBeenCalledWith('saved-token');
    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      accessToken: 'saved-token',
      student: profile,
    });
  });

  it('removes expired credentials and returns to signed-out state', async () => {
    const expiredError = new (jest.requireMock('../services/api').ApiClientError)(
      401,
    );
    getCredentials.mockResolvedValue({
      username: profile.matricule_number,
      password: 'expired-token',
      service: 'com.powercode.attendance.student-session',
      storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });
    getProfile.mockRejectedValue(expiredError);
    resetCredentials.mockResolvedValue(true);

    await useAuthStore.getState().restoreSession();

    expect(resetCredentials).toHaveBeenCalledWith({
      service: 'com.powercode.attendance.student-session',
    });
    expect(useAuthStore.getState()).toMatchObject({
      status: 'signedOut',
      accessToken: null,
      student: null,
      restoreError: 'Your saved sign-in has expired. Please sign in again.',
    });
  });
});
