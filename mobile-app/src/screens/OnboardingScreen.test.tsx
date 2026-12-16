import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text, TextInput } from 'react-native';
import {
  getDepartments,
  registerStudent,
  type StudentProfile,
} from '../services/api';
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
  registerStudent: jest.fn(),
}));

const profile: StudentProfile = {
  matricule_number: 'LMUI-26-0042',
  fullname: 'Student Example',
  email: 'student@example.edu',
  department_id: '4',
  department_name: 'Computer Science',
  level: 300,
};

const departments = jest.mocked(getDepartments);
const registerAccount = jest.mocked(registerStudent);

function visibleText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map(node => String(node.props.children))
    .join(' ');
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({
    status: 'signedOut',
    accessToken: null,
    student: null,
    restoreError: null,
    matriculePrefill: '',
  });
  departments.mockResolvedValue([
    { dept_id: '4', dept_name: 'Computer Science' },
  ]);
  registerAccount.mockResolvedValue(profile);
});

it('creates an account, simulates device binding, and prefills the next sign-in', async () => {
  let resolveDepartmentList: (
    value: { dept_id: string; dept_name: string }[],
  ) => void = () => undefined;
  departments.mockReturnValue(
    new Promise(resolve => {
      resolveDepartmentList = resolve;
    }),
  );
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <OnboardingScreen
          restoreError={null}
          onRetryRestore={() => undefined}
        />
      </SafeAreaProvider>,
    );
  });
  await ReactTestRenderer.act(async () => {
    resolveDepartmentList([
      { dept_id: '1', dept_name: 'SOFTWARE ENGINEERING' },
      { dept_id: '4', dept_name: 'Computer Science' },
    ]);
    await new Promise<void>(resolve => setImmediate(resolve));
  });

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
  expect(visibleText(renderer!)).toContain('SOFTWARE ENGINEERING');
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
  expect(visibleText(renderer!)).toContain('does not use biometrics');

  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'simulate-device-binding' })
      .props.onPress();
  });

  const identifier = renderer!.root.findByProps({
    testID: 'student-identifier',
  }) as ReactTestRenderer.ReactTestInstance;
  expect(identifier.findByType(TextInput).props.value as string).toBe(
    profile.matricule_number,
  );
  expect(visibleText(renderer!)).toContain('Device binding was simulated');
  expect(useAuthStore.getState().matriculePrefill).toBe(
    profile.matricule_number,
  );
});
