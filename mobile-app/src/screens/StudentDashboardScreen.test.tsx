import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, Text } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import StudentDashboardScreen from './StudentDashboardScreen';
import { useAuthStore } from '../state/authStore';
import type { StudentProfile } from '../services/api';
import { colors } from '../theme';
import { getAttendanceHistory, getMyBiometricDevice } from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';
import { activateRegisteredDeviceKey } from '../native/biometricAttendance';
import { requestLocationPermission } from '../services/presence-capture';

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
  ApiClientError: jest.requireActual('../services/api').ApiClientError,
  getAttendanceHistory: jest.fn(),
  getMyBiometricDevice: jest.fn(),
}));

const mockCamera = {
  hasPermission: true,
  canRequestPermission: false,
  requestPermission: jest.fn(),
};
jest.mock('react-native-vision-camera', () => ({
  useCameraPermission: () => mockCamera,
}));

// The live camera is native-only; tests drive its `onScanned` callback.
const mockCameraProps: {
  current: null | {
    onScanned: (value: string) => void;
    onError: (error: Error) => void;
  };
} = {
  current: null,
};
jest.mock('./dashboard/QrCameraView', () => {
  const ReactRuntime = require('react');
  const Native = require('react-native');
  return function MockQrCameraView(props: {
    onScanned: (value: string) => void;
    onError: (error: Error) => void;
  }) {
    mockCameraProps.current = props;
    return ReactRuntime.createElement(Native.View, { testID: 'qr-camera' });
  };
});

const mockRunCheckIn = jest.fn();
jest.mock('../services/check-in', () => ({
  createCheckInController: () => ({ isBusy: () => false, run: mockRunCheckIn }),
}));

jest.mock('../services/presence-capture', () => ({
  requestLocationPermission: jest.fn(),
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
const getHistory = jest.mocked(getAttendanceHistory);
const requestLocation = jest.mocked(requestLocationPermission);

const historyItem = {
  id: '9',
  session_id: '44',
  sync_mode: 'ONLINE_REALTIME' as const,
  status: 'REVIEW_REQUIRED' as const,
  signature_verified: true,
  gps_verified: true,
  wifi_verified: null,
  scanned_at: '2026-12-01T08:00:00.000Z',
  recorded_at: '2026-12-01T08:00:01.000Z',
  course_name: 'Software Construction',
  course_code: 'SWE301',
};

async function renderDashboard() {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  return renderer!;
}

function countHost(
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) {
  return renderer.root.findAll(
    node => node.props.testID === testID && typeof node.type === 'string',
  ).length;
}

async function press(
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) {
  await ReactTestRenderer.act(async () => {
    await renderer.root.findByProps({ testID }).props.onPress();
  });
}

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
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: 'android',
  });
  activateRegisteredKey.mockResolvedValue(undefined);
  mockCamera.hasPermission = true;
  mockCamera.canRequestPermission = false;
  mockCameraProps.current = null;
  requestLocation.mockResolvedValue('granted');
  getHistory.mockResolvedValue({
    items: [],
    pagination: { limit: 20, offset: 0, has_more: false },
  });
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

it('shows no sample attendance anywhere in the dashboard', async () => {
  const renderer = await renderDashboard();
  const content = visibleText(renderer);
  expect(content).not.toMatch(/DEMO|Demo record|sample/i);
  expect(content).toContain('Scan attendance code');
  expect(content).toContain('No check-ins waiting');
  expect(content).toContain('No attendance yet');
  expect(getHistory).toHaveBeenCalledWith('signed-token', { limit: 20 });
});

it('lists server-confirmed history with its verdict and evidence', async () => {
  getHistory.mockResolvedValue({
    items: [historyItem],
    pagination: { limit: 20, offset: 0, has_more: false },
  });
  const renderer = await renderDashboard();
  const content = visibleText(renderer);
  expect(content).toContain('SWE301');
  expect(content).toContain('REVIEW REQUIRED');
  expect(content).toContain('Network not confirmed');
});

it('shows a history load error instead of inventing records', async () => {
  getHistory.mockRejectedValue(new Error('Could not reach the server.'));
  const renderer = await renderDashboard();
  expect(
    renderer.root.findByProps({ testID: 'history-error' }).props.children,
  ).toBe('Could not reach the server.');
  expect(visibleText(renderer)).not.toContain('No attendance yet');
});

it('scans, checks in, shows the server verdict, and reloads history', async () => {
  mockRunCheckIn.mockResolvedValue({
    kind: 'recorded',
    attendance: { ...historyItem, status: 'PRESENT', wifi_verified: true },
    presence: null,
    reconciled: false,
    timings: null,
  });
  const renderer = await renderDashboard();

  await press(renderer, 'scan-start');
  expect(requestLocation).toHaveBeenCalled();
  expect(countHost(renderer, 'qr-camera')).toBe(1);

  await ReactTestRenderer.act(async () => {
    await (mockCameraProps.current!.onScanned('scanned.qr.value') as unknown);
  });

  expect(mockRunCheckIn).toHaveBeenCalledWith(
    expect.objectContaining({
      rawQr: 'scanned.qr.value',
      accessToken: 'signed-token',
      matriculeNumber: profile.matricule_number,
    }),
  );
  expect(countHost(renderer, 'qr-camera')).toBe(0);
  expect(
    renderer.root.findByProps({ testID: 'scan-outcome-title' }).props.children,
  ).toBe('You’re checked in');
  expect(getHistory).toHaveBeenCalledTimes(2);
});

it('explains a review verdict using the server evidence flags', async () => {
  mockRunCheckIn.mockResolvedValue({
    kind: 'recorded',
    attendance: { ...historyItem, gps_verified: false, wifi_verified: null },
    presence: null,
    reconciled: false,
    timings: null,
  });
  const renderer = await renderDashboard();
  await press(renderer, 'scan-start');
  await ReactTestRenderer.act(async () => {
    await (mockCameraProps.current!.onScanned('qr') as unknown);
  });
  const content = visibleText(renderer);
  expect(content).toContain('Recorded for review');
  expect(content).toContain('Your location was outside the classroom area.');
  expect(content).toContain('The classroom network could not be confirmed.');
});

it('offers a rescan after a failed check-in and records nothing', async () => {
  mockRunCheckIn.mockResolvedValue({
    kind: 'failed',
    code: 'ONLINE_UNAVAILABLE',
    action: 'retry',
    message: 'The attendance server did not respond within 3 seconds.',
  });
  const renderer = await renderDashboard();
  await press(renderer, 'scan-start');
  await ReactTestRenderer.act(async () => {
    await (mockCameraProps.current!.onScanned('qr') as unknown);
  });
  expect(visibleText(renderer)).toContain('Server unavailable');
  expect(getHistory).toHaveBeenCalledTimes(1);

  await press(renderer, 'scan-outcome-primary');
  expect(countHost(renderer, 'qr-camera')).toBe(1);
});

it('does not open the camera without permission', async () => {
  mockCamera.hasPermission = false;
  mockCamera.canRequestPermission = true;
  mockCamera.requestPermission.mockResolvedValue(false);
  const renderer = await renderDashboard();
  await press(renderer, 'scan-start');
  expect(countHost(renderer, 'qr-camera')).toBe(0);
  expect(visibleText(renderer)).toContain('Camera access is off');
  expect(requestLocation).not.toHaveBeenCalled();
});

it('warns that a check-in will need review when location is refused', async () => {
  requestLocation.mockResolvedValue('denied');
  const renderer = await renderDashboard();
  await press(renderer, 'scan-start');
  expect(countHost(renderer, 'location-notice')).toBe(1);
  expect(countHost(renderer, 'qr-camera')).toBe(1);
});

it('closes the camera when the student leaves the scan tab', async () => {
  const renderer = await renderDashboard();
  await press(renderer, 'scan-start');
  expect(countHost(renderer, 'qr-camera')).toBe(1);
  await press(renderer, 'dashboard-tab-history');
  expect(countHost(renderer, 'qr-camera')).toBe(0);
});

it('lets an existing account enroll when no active device is registered', async () => {
  getMyDevice.mockResolvedValueOnce(null).mockResolvedValueOnce({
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

it('closes the camera and explains a native camera failure', async () => {
  const renderer = await renderDashboard();
  await press(renderer, 'scan-start');
  await ReactTestRenderer.act(async () => {
    mockCameraProps.current!.onError(
      new Error('No default back Camera found!'),
    );
  });
  expect(countHost(renderer, 'qr-camera')).toBe(0);
  expect(visibleText(renderer)).toContain(
    'This phone has no back camera available for scanning.',
  );
  expect(mockRunCheckIn).not.toHaveBeenCalled();
});
