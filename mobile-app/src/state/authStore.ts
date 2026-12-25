import * as Keychain from 'react-native-keychain';
import { create } from 'zustand';
import {
  ApiClientError,
  getStudentProfile,
  loginStudent,
  type StudentProfile,
  type StudentSession,
} from '../services/api';
import { loginStudentBiometrically } from '../services/biometric-login';

const KEYCHAIN_SERVICE = 'com.powercode.attendance.student-session';

type AuthStatus = 'restoring' | 'signedOut' | 'authenticated';

type AuthState = {
  status: AuthStatus;
  accessToken: string | null;
  student: StudentProfile | null;
  restoreError: string | null;
  matriculePrefill: string;
  restoreSession: () => Promise<void>;
  signIn: (identifier: string, password: string) => Promise<void>;
  signInWithBiometrics: (matriculeNumber: string) => Promise<void>;
  signInWithSession: (session: StudentSession) => Promise<void>;
  signOut: () => Promise<void>;
  setMatriculePrefill: (matricule: string) => void;
};

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function saveSession(session: StudentSession): Promise<void> {
  try {
    const saved = await Keychain.setGenericPassword(
      session.student.matricule_number,
      session.access_token,
      {
        service: KEYCHAIN_SERVICE,
        accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      },
    );
    if (!saved) {
      throw new Error('Secure storage did not save the sign-in.');
    }
  } catch {
    throw new Error(
      'Secure sign-in storage is unavailable. You have not been signed in.',
    );
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'restoring',
  accessToken: null,
  student: null,
  restoreError: null,
  matriculePrefill: '',

  restoreSession: async () => {
    set({ status: 'restoring', restoreError: null });
    try {
      const credentials = await Keychain.getGenericPassword({
        service: KEYCHAIN_SERVICE,
      });
      if (!credentials) {
        set({ status: 'signedOut', accessToken: null, student: null });
        return;
      }

      const student = await getStudentProfile(credentials.password);
      set({
        status: 'authenticated',
        accessToken: credentials.password,
        student,
        restoreError: null,
      });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        try {
          const cleared = await Keychain.resetGenericPassword({
            service: KEYCHAIN_SERVICE,
          });
          if (!cleared) {
            throw new Error('Stored credentials were not removed.');
          }
        } catch {
          set({
            status: 'signedOut',
            accessToken: null,
            student: null,
            restoreError:
              'Your saved sign-in has expired and could not be cleared. Sign in again after restarting the app.',
          });
          return;
        }
        set({
          status: 'signedOut',
          accessToken: null,
          student: null,
          restoreError: 'Your saved sign-in has expired. Please sign in again.',
        });
        return;
      }
      set({
        status: 'signedOut',
        accessToken: null,
        student: null,
        restoreError: messageFrom(
          error,
          'Your saved sign-in could not be restored. Try again.',
        ),
      });
    }
  },

  signIn: async (identifier, password) => {
    const session = await loginStudent(identifier, password);
    await saveSession(session);
    set({
      status: 'authenticated',
      accessToken: session.access_token,
      student: session.student,
      restoreError: null,
      matriculePrefill: '',
    });
  },

  signInWithBiometrics: async (matriculeNumber) => {
    const session = await loginStudentBiometrically(matriculeNumber);
    await saveSession(session);
    set({
      status: 'authenticated',
      accessToken: session.access_token,
      student: session.student,
      restoreError: null,
      matriculePrefill: '',
    });
  },

  signInWithSession: async (session) => {
    await saveSession(session);
    set({
      status: 'authenticated',
      accessToken: session.access_token,
      student: session.student,
      restoreError: null,
      matriculePrefill: '',
    });
  },

  signOut: async () => {
    const cleared = await Keychain.resetGenericPassword({
      service: KEYCHAIN_SERVICE,
    });
    if (!cleared) {
      throw new Error('Secure storage did not clear the saved sign-in.');
    }
    set({
      status: 'signedOut',
      accessToken: null,
      student: null,
      restoreError: null,
    });
  },

  setMatriculePrefill: (matricule) => set({ matriculePrefill: matricule }),
}));
