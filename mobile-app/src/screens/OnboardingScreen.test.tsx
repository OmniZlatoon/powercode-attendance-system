import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text, TextInput } from 'react-native';
import {
  getDepartments,
  loginStudent,
  registerStudent,
  type StudentProfile,
  type StudentSession,
} from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';
import OnboardingScreen from './OnboardingScreen';
import { useAuthStore } from '../state/authStore';

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'local-only' },
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactRuntime = require('react');
  const Native = require('react-native');
  const SafeAreaContainer = ({ children, ...props }: { children: unknown }) =>
    ReactRuntime.createElement(Native.View, props, children);
  return {
    SafeAreaProvider: SafeAreaContainer,
    SafeAreaView: SafeAreaContainer,
  };
});

jest.mock('../services/api', () => ({
  ApiClientError: class ApiClientError extends Error {},
  getDepartments: jest.fn(),
  loginStudent: jest.fn(),
  registerStudent: jest.fn(),
}));

jest.mock('../services/device-enrollment', () => ({
  registerDeviceForCurrentPlatform: jest.fn(),
}));

const profile: StudentProfile = {
  matricule_number: 'LMUI-26-0042',
  fullname: 'Student Example',
  email: 'student@example.edu',
  department_id: '4',
  department_name: 'Computer Science',
  level: 300,
};

const session: StudentSession = {
  access_token: 'enrollment-token',
  token_type: 'Bearer',
  expires_in: 900,
  student: profile,
};

const departments = jest.mocked(getDepartments);
const login = jest.mocked(loginStudent);
const registerAccount = jest.mocked(registerStudent);
const biometricSignIn = jest.fn<Promise<void>, [string]>();

function visibleText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map(node => String(node.props.children))
    .join(' ');
}

// Unmounting stops the screen's animations before Jest tears down.
const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    for (const renderer of mounted.splice(0)) renderer.unmount();
  });
});

beforeEach(() => {
  jest.clearAllMocks();
  ReactTestRenderer.act(() => {
    useAuthStore.setState({
      status: 'signedOut',
      accessToken: null,
      student: null,
      restoreError: null,
      matriculePrefill: '',
      signInWithBiometrics: biometricSignIn,
    });
  });
  departments.mockResolvedValue([
    { dept_id: '4', dept_name: 'Computer Science' },
  ]);
  login.mockResolvedValue(session);
  registerAccount.mockResolvedValue(profile);
  biometricSignIn.mockResolvedValue(undefined);
});

it('creates an account without claiming enrollment and returns to sign in explicitly', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <OnboardingScreen
          restoreError={null}
          onRetryRestore={() => undefined}
        />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  mounted.push(renderer!);

  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'tab-create-account' })
      .props.onPress();
  });
  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'student-fullname' })
      .props.onChangeText(profile.fullname);
    renderer!.root
      .findByProps({ testID: 'student-email' })
      .props.onChangeText(profile.email);
    renderer!.root
      .findByProps({ testID: 'student-register-password' })
      .props.onChangeText('a secure password');
  });
  await ReactTestRenderer.act(() => {
    renderer!.root.findByProps({ testID: 'department-picker' }).props.onPress();
  });
  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'department-option-4' })
      .props.onPress();
    renderer!.root.findByProps({ testID: 'level-300' }).props.onPress();
  });
  await ReactTestRenderer.act(async () => {
    await renderer!.root
      .findByProps({ testID: 'student-register-submit' })
      .props.onPress();
  });

  expect(registerAccount).toHaveBeenCalledWith({
    fullname: profile.fullname,
    email: profile.email,
    password: 'a secure password',
    department_id: profile.department_id,
    level: 300,
  });
  expect(visibleText(renderer!)).toContain(
    'Enrollment completes only after the server verifies the challenge-bound key proof and records this device.',
  );
  expect(visibleText(renderer!)).not.toContain('simulation only');
  expect(registerDeviceForCurrentPlatform).not.toHaveBeenCalled();

  await ReactTestRenderer.act(() => {
    renderer!.root.findByProps({ testID: 'return-to-sign-in' }).props.onPress();
  });

  const identifier = renderer!.root.findByProps({
    testID: 'student-identifier',
  }) as ReactTestRenderer.ReactTestInstance;
  expect(identifier.findByType(TextInput).props.value as string).toBe(
    profile.matricule_number,
  );
  expect(visibleText(renderer!)).toContain(
    'Device enrollment was not completed',
  );
  expect(useAuthStore.getState().matriculePrefill).toBe(
    profile.matricule_number,
  );
});

it('offers biometric sign-in and requires a matricule for the local device key', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <OnboardingScreen
          restoreError={null}
          onRetryRestore={() => undefined}
        />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  mounted.push(renderer!);

  expect(visibleText(renderer!)).toContain('Sign in with biometrics');
  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'student-identifier' })
      .props.onChangeText(profile.email);
  });
  await ReactTestRenderer.act(async () => {
    await renderer!.root
      .findByProps({ testID: 'student-biometric-sign-in' })
      .props.onPress();
  });
  expect(visibleText(renderer!)).toContain(
    'Enter your matricule number to use biometric sign-in.',
  );
  expect(biometricSignIn).not.toHaveBeenCalled();

  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'student-identifier' })
      .props.onChangeText(profile.matricule_number);
  });
  await ReactTestRenderer.act(async () => {
    await renderer!.root
      .findByProps({ testID: 'student-biometric-sign-in' })
      .props.onPress();
  });
  expect(biometricSignIn).toHaveBeenCalledWith(profile.matricule_number);
});
