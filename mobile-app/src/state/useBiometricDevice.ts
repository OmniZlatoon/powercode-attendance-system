import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { activateRegisteredDeviceKey } from '../native/biometricAttendance';
import {
  getMyBiometricDevice,
  type BiometricDevice,
  type StudentProfile,
} from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';

export type BiometricDeviceState = {
  device: BiometricDevice | null;
  loading: boolean;
  submitting: boolean;
  statusError: string;
  registerError: string;
  keyRepairError: string;
  reload: () => Promise<void>;
  register: () => Promise<void>;
};

/**
 * The account's registered biometric device. Runs as soon as the student
 * signs in, because it also re-links this phone's local signing key to the
 * key the server has on record (needed before any check-in can be signed).
 */
export function useBiometricDevice(
  accessToken: string | null,
  student: StudentProfile | null,
): BiometricDeviceState {
  const [device, setDevice] = useState<BiometricDevice | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [registerError, setRegisterError] = useState('');
  const [keyRepairError, setKeyRepairError] = useState('');

  const reload = useCallback(async () => {
    if (!accessToken) {
      setStatusError('Sign in again to check device enrollment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setStatusError('');
    setKeyRepairError('');
    try {
      const registered = await getMyBiometricDevice(accessToken);
      setDevice(registered);
      if (
        registered?.platform === 'ANDROID' &&
        Platform.OS === 'android' &&
        student
      ) {
        try {
          await activateRegisteredDeviceKey(
            student.matricule_number,
            registered.key_id,
          );
        } catch {
          setKeyRepairError(
            'The server has an active biometric device for this account, but this phone could not find its matching secure key. Contact your administrator to verify device recovery or re-enrollment.',
          );
        }
      }
    } catch (error) {
      setStatusError(
        error instanceof Error
          ? error.message
          : 'Device enrollment status could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, student]);

  useEffect(() => {
    reload();
  }, [reload]);

  const register = useCallback(async () => {
    if (!accessToken || !student) {
      setRegisterError('Sign in again before registering this device.');
      return;
    }
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      setRegisterError(
        'Device enrollment is available only on Android and iOS.',
      );
      return;
    }
    setRegisterError('');
    setSubmitting(true);
    try {
      await registerDeviceForCurrentPlatform(
        accessToken,
        student.matricule_number,
      );
      const registered = await getMyBiometricDevice(accessToken);
      if (!registered) {
        throw new Error(
          'The server did not confirm the new device registration. Retry or contact support.',
        );
      }
      setDevice(registered);
    } catch (error) {
      setRegisterError(
        error instanceof Error
          ? error.message
          : 'Device enrollment failed. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }, [accessToken, student]);

  return {
    device,
    loading,
    submitting,
    statusError,
    registerError,
    keyRepairError,
    reload,
    register,
  };
}
