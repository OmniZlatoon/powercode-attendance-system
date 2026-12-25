import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, Text } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import StudentDashboardScreen from './StudentDashboardScreen';
import { useAuthStore } from '../state/authStore';
import type { StudentProfile } from '../services/api';
import { colors } from '../theme';
import { getMyBiometricDevice } from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';
import { activateRegisteredDeviceKey } from '../native/biometricAttendance';

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'local-only' },
  resetGenericPassword: jest.fn().mockResolvedValue(true),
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
  getMyBiometricDevice: jest.fn(),
}));

jest.mock('../services/device-enrollment', () => ({
  registerDeviceForCurrentPlatform: jest.fn(),
}));

jest.mock('../native/biometricAttendance', () => ({
  activateRegisteredDeviceKey: jest.fn(),
}));

const getMyDevice = jest.mocked(getMyBiometricDevice);
const registerDevice = jest.mocked(registerDeviceForCurrentPlatform);
const activateRegisteredKey = jest.mocked(activateRegisteredDeviceKey);

const profile: StudentProfile = {
  matricule_number: 'LMUI-26-0001',
  fullname: 'Student Example',
  email: 'student@example.edu',
  department_id: '4',
  department_name: 'Computer Science',
  level: 300,
};

function visibleText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map(node => String(node.props.children))
    .join(' ');
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  activateRegisteredKey.mockResolvedValue(undefined);
  getMyDevice.mockResolvedValue({
    id: '31',
    platform: 'ANDROID',
    key_id: 'a'.repeat(64),
    status: 'ACTIVE',
  });
  useAuthStore.setState({
    status: 'authenticated',
    accessToken: 'signed-token',
    student: profile,
    restoreError: null,
    matriculePrefill: '',
  });
});

it('shows clearly labeled sample data across all dashboard pages', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  const content = visibleText(renderer!);
  expect(content).toContain('DEMO PREVIEW');
  expect(content).toContain('Camera scanning is not connected');
  expect(content).toContain('Sample queue data');
  expect(content).toContain('No campus sync');
  expect(content).toContain('Recent examples');
  expect(content).toContain('Demo record');
});

it('lets an existing account enroll when no active device is registered', async () => {
  getMyDevice
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      id: '32',
      platform: 'ANDROID',
      key_id: 'b'.repeat(64),
      status: 'ACTIVE',
    });
  registerDevice.mockResolvedValue(undefined);
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });

  expect(visibleText(renderer!)).toContain('Register this phone');
  await ReactTestRenderer.act(async () => {
    await renderer!.root
      .findByProps({ testID: 'register-existing-device' })
      .props.onPress();
  });

  expect(registerDevice).toHaveBeenCalledWith(
    'signed-token',
    profile.matricule_number,
  );
  expect(visibleText(renderer!)).toContain(
    'A biometric signing key is registered for this account.',
  );
});

it('repairs the Android key mapping using the server active key identifier', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });

  expect(activateRegisteredKey).toHaveBeenCalledWith(
    profile.matricule_number,
    'a'.repeat(64),
  );
  expect(visibleText(renderer!)).not.toContain(
    'Contact your administrator to verify device recovery or re-enrollment.',
  );
});

it('shows an actionable message when the local key cannot be matched to the server', async () => {
  activateRegisteredKey.mockRejectedValue(new Error('No matching key'));
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });

  expect(visibleText(renderer!)).toContain(
    'The server has an active biometric device for this account, but this phone could not find its matching secure key.',
  );
});

it('uses Material Icons and changes tabs when the horizontal pager is swiped', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });

  const scanTab = renderer!.root.findByProps({ testID: 'dashboard-tab-scan' });
  const queueTab = renderer!.root.findByProps({
    testID: 'dashboard-tab-queue',
  });
  const historyTab = renderer!.root.findByProps({
    testID: 'dashboard-tab-history',
  });
  expect(scanTab.findByType(MaterialIcons).props.name).toBe('qr-code-scanner');
  expect(queueTab.findByType(MaterialIcons).props.name).toBe('sync');
  expect(historyTab.findByType(MaterialIcons).props.name).toBe('history');

  const pager = renderer!.root.findByProps({
    testID: 'dashboard-screen-pager',
  });
  await ReactTestRenderer.act(() => {
    pager.props.onLayout({
      nativeEvent: { layout: { width: 360 } },
    });
  });

  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'dashboard-screen-pager' })
      .props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: 360 } },
      });
  });
  expect(
    renderer!.root.findByProps({ testID: 'dashboard-screen-title' }).props
      .children,
  ).toBe('Sync Queue');
  expect(
    renderer!.root
      .findByProps({ testID: 'dashboard-tab-queue' })
      .findByType(MaterialIcons).props.color,
  ).toBe(colors.primaryText);

  await ReactTestRenderer.act(() => {
    renderer!.root
      .findByProps({ testID: 'dashboard-screen-pager' })
      .props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: 0 } },
      });
  });
  expect(
    renderer!.root.findByProps({ testID: 'dashboard-screen-title' }).props
      .children,
  ).toBe('Scan QR');
  expect(
    renderer!.root
      .findByProps({ testID: 'dashboard-tab-scan' })
      .findByType(MaterialIcons).props.color,
  ).toBe(colors.primaryText);
});
