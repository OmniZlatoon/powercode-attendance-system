import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, StyleSheet, Text } from 'react-native';
import Share from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import StudentDashboardScreen from './StudentDashboardScreen';
import { useAuthStore } from '../state/authStore';
import { useHistoryStore } from '../state/historyStore';
import { useThemeStore } from '../design/theme-store';
import {
  getAttendanceHistory,
  getMyBiometricDevice,
  type AttendanceHistoryItem,
  type StudentProfile,
} from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';
import { activateRegisteredDeviceKey } from '../native/biometricAttendance';
import {
  ensureLocationServicesOn,
  openLocationSettings,
  requestLocationPermission,
} from '../services/presence-capture';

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
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

// Pages open and close at once here; SlideOver's animation is not under test.
jest.mock('../components/SlideOver', () => {
  const ReactRuntime = require('react');
  const Native = require('react-native');
  return function MockSlideOver(props: {
    visible: boolean;
    children: unknown;
  }) {
    return props.visible
      ? ReactRuntime.createElement(Native.View, null, props.children)
      : null;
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

// The live camera is native-only; tests drive its callbacks.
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
  ensureLocationServicesOn: jest.fn(),
  openLocationSettings: jest.fn(),
  requestLocationPermission: jest.fn(),
}));

// The survey screen reads live sensors; its own test covers it.
jest.mock('./HallSurveyScreen', () => {
  const ReactRuntime = require('react');
  const Native = require('react-native');
  return function MockHallSurveyScreen(props: { onBack: () => void }) {
    return ReactRuntime.createElement(Native.Pressable, {
      onPress: props.onBack,
      testID: 'mock-hall-survey',
    });
  };
});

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
const ensureLocationOn = jest.mocked(ensureLocationServicesOn);
const openLocation = jest.mocked(openLocationSettings);
const capture = jest.mocked(captureRef);
const shareOpen = jest.mocked(Share.open);

const historyItem: AttendanceHistoryItem = {
  id: '9',
  session_id: '44',
  sync_mode: 'ONLINE_REALTIME',
  status: 'REVIEW_REQUIRED',
  signature_verified: true,
  gps_verified: true,
  wifi_verified: null,
  scanned_at: '2026-12-01T08:00:00.000Z',
  recorded_at: '2026-12-01T08:00:01.000Z',
  course_name: 'Software Construction',
  course_code: 'SWE301',
  hall_name: 'Example Hall A',
  wifi_network: null,
};

/** `count` records, newest first, alternating between two courses. */
function manyRecords(count: number): AttendanceHistoryItem[] {
  return Array.from({ length: count }, (_, index) => ({
    ...historyItem,
    id: String(100 + index),
    session_id: String(500 + index),
    status: 'PRESENT' as const,
    wifi_verified: true,
    wifi_network: 'Example-Campus',
    course_code: index % 2 === 0 ? 'SWE301' : 'NET210',
    course_name: index % 2 === 0 ? 'Software Construction' : 'Networks',
    scanned_at: new Date(Date.UTC(2026, 10, 30 - index, 8)).toISOString(),
    recorded_at: new Date(
      Date.UTC(2026, 10, 30 - index, 8, 0, 1),
    ).toISOString(),
  }));
}

function historyPage(items: AttendanceHistoryItem[]) {
  return {
    items,
    pagination: { limit: 100, offset: 0, has_more: false },
  };
}

const profile: StudentProfile = {
  matricule_number: 'LMUI-26-0001',
  fullname: 'Student Example',
  email: 'student@example.edu',
  department_id: '4',
  department_name: 'Computer Science',
  level: 300,
};

type Renderer = ReactTestRenderer.ReactTestRenderer;

const mounted: Renderer[] = [];

async function renderDashboard(): Promise<Renderer> {
  let renderer: Renderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  mounted.push(renderer!);
  return renderer!;
}

function hostNodes(renderer: Renderer, testID: string) {
  return renderer.root.findAll(
    node => node.props.testID === testID && typeof node.type === 'string',
  );
}

function countHost(renderer: Renderer, testID: string) {
  return hostNodes(renderer, testID).length;
}

function flatten(children: unknown): string {
  if (Array.isArray(children)) return children.map(flatten).join('');
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  return '';
}

/** The text of the host element carrying `testID`. */
function hostText(renderer: Renderer, testID: string): string {
  const [node] = hostNodes(renderer, testID);
  if (!node) throw new Error(`No element with testID ${testID}`);
  return flatten(node.props.children);
}

async function press(renderer: Renderer, testID: string) {
  await ReactTestRenderer.act(async () => {
    await renderer.root.findByProps({ testID }).props.onPress();
  });
}

async function scan(renderer: Renderer, value = 'scanned.qr.value') {
  await ReactTestRenderer.act(async () => {
    await (mockCameraProps.current!.onScanned(value) as unknown);
  });
}

async function openCamera(renderer: Renderer) {
  await press(renderer, 'open-scan');
  await press(renderer, 'scan-start');
}

function visibleText(renderer: Renderer): string {
  return renderer.root
    .findAllByType(Text)
    .map(node => flatten(node.props.children))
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
  ensureLocationOn.mockResolvedValue('on');
  openLocation.mockResolvedValue(undefined);
  getHistory.mockResolvedValue(historyPage([]));
  getMyDevice.mockResolvedValue({
    id: '31',
    platform: 'ANDROID',
    key_id: 'a'.repeat(64),
    status: 'ACTIVE',
  });
  useHistoryStore.getState().reset();
  useThemeStore.setState({ themeId: 'google-light' });
  useAuthStore.setState({
    status: 'authenticated',
    accessToken: 'signed-token',
    student: profile,
    restoreError: null,
    matriculePrefill: '',
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    for (const renderer of mounted.splice(0)) renderer.unmount();
  });
});

describe('dashboard', () => {
  it('opens on the dashboard with no sample attendance', async () => {
    const renderer = await renderDashboard();
    expect(hostText(renderer, 'dashboard-screen-title')).toBe('Dashboard');
    expect(countHost(renderer, 'dashboard-empty')).toBe(1);
    expect(countHost(renderer, 'dashboard-analytics')).toBe(0);
    expect(visibleText(renderer)).not.toMatch(/DEMO|Demo record|sample/i);
    expect(getHistory).toHaveBeenCalledWith('signed-token', {
      limit: 100,
      offset: 0,
    });
  });

  it('keeps the student profile off the dashboard', async () => {
    const renderer = await renderDashboard();
    expect(visibleText(renderer)).not.toContain(profile.fullname);
    expect(countHost(renderer, 'profile-screen')).toBe(0);
  });

  it('summarises the whole history in the overview', async () => {
    getHistory.mockResolvedValue(
      historyPage([
        ...manyRecords(3),
        {
          ...historyItem,
          scanned_at: '2026-11-01T08:00:00.000Z',
          recorded_at: '2026-11-01T08:00:01.000Z',
        },
      ]),
    );
    const renderer = await renderDashboard();
    expect(countHost(renderer, 'dashboard-analytics')).toBe(1);
    expect(hostText(renderer, 'attendance-rate')).toBe('75%');
    expect(visibleText(renderer)).toContain('Streak');
    expect(countHost(renderer, 'activity-chart')).toBe(1);
    expect(countHost(renderer, 'chart-bar')).toBe(1);
    expect(countHost(renderer, 'course-breakdown')).toBe(1);
  });

  it('loads every page of history before computing statistics', async () => {
    const records = manyRecords(7);
    getHistory
      .mockResolvedValueOnce({
        items: records.slice(0, 4),
        pagination: { limit: 100, offset: 0, has_more: true },
      })
      .mockResolvedValueOnce({
        items: records.slice(4),
        pagination: { limit: 100, offset: 100, has_more: false },
      });
    const renderer = await renderDashboard();
    expect(getHistory).toHaveBeenNthCalledWith(2, 'signed-token', {
      limit: 100,
      offset: 100,
    });
    expect(useHistoryStore.getState().items).toHaveLength(7);
    expect(hostText(renderer, 'attendance-rate')).toBe('100%');
  });

  it('shows a load error with a retry instead of inventing records', async () => {
    getHistory.mockRejectedValueOnce(new Error('Could not reach the server.'));
    const renderer = await renderDashboard();
    expect(countHost(renderer, 'history-error')).toBe(1);
    expect(visibleText(renderer)).toContain('Could not reach the server.');
    expect(countHost(renderer, 'dashboard-empty')).toBe(0);

    await press(renderer, 'history-retry');
    expect(countHost(renderer, 'history-error')).toBe(0);
    expect(countHost(renderer, 'dashboard-empty')).toBe(1);
  });

  it('prompts to register the phone when no device is active', async () => {
    getMyDevice.mockResolvedValue(null);
    const renderer = await renderDashboard();
    expect(countHost(renderer, 'device-banner')).toBe(1);
    await press(renderer, 'device-banner');
    expect(countHost(renderer, 'profile-screen')).toBe(1);
  });

  it('switches tabs from the bottom navigation', async () => {
    const renderer = await renderDashboard();
    await press(renderer, 'dashboard-tab-queue');
    expect(hostText(renderer, 'dashboard-screen-title')).toBe('Sync Queue');
    expect(countHost(renderer, 'queue-empty')).toBe(1);

    await press(renderer, 'dashboard-tab-history');
    expect(hostText(renderer, 'dashboard-screen-title')).toBe('History');
    expect(countHost(renderer, 'history-tab')).toBe(1);
    expect(
      hostNodes(renderer, 'dashboard-tab-history')[0].props.accessibilityState,
    ).toEqual({ selected: true });

    await press(renderer, 'dashboard-tab-dashboard');
    expect(countHost(renderer, 'dashboard-tab')).toBe(1);
  });

  it('explains the streak on a page that the X closes', async () => {
    // 28-30 Nov, all present: one complete 3-day block.
    getHistory.mockResolvedValue(historyPage(manyRecords(3)));
    const renderer = await renderDashboard();
    expect(countHost(renderer, 'stat-streak-info')).toBe(1);
    expect(countHost(renderer, 'streak-info')).toBe(0);

    await press(renderer, 'stat-streak');
    expect(countHost(renderer, 'streak-info')).toBe(1);
    expect(hostText(renderer, 'streak-info-value')).toBe('1');
    expect(visibleText(renderer)).toContain('All present adds 1');
    expect(hostText(renderer, 'streak-info-block-state')).toMatch(
      /^No check-ins yet/,
    );

    await press(renderer, 'streak-info-close');
    expect(countHost(renderer, 'streak-info')).toBe(0);
  });

  it('opens History from "See all"', async () => {
    getHistory.mockResolvedValue(historyPage(manyRecords(2)));
    const renderer = await renderDashboard();
    await press(renderer, 'dashboard-see-all');
    expect(countHost(renderer, 'history-tab')).toBe(1);
  });
});

describe('activity chart', () => {
  async function renderWithRecords(records = manyRecords(6)) {
    getHistory.mockResolvedValue(historyPage(records));
    return renderDashboard();
  }

  it('shows check-ins by week as a bar chart by default', async () => {
    const renderer = await renderWithRecords();
    expect(hostText(renderer, 'activity-caption')).toMatch(
      /^Last 8 weeks · \d+ check-ins?$/,
    );
    expect(countHost(renderer, 'chart-bar')).toBe(1);
  });

  it('switches between days, weeks, months and years', async () => {
    const renderer = await renderWithRecords();
    const captions: Record<string, RegExp> = {
      day: /^Last 14 days · /,
      month: /^Last 12 months · /,
      year: /^Last 5 years · 6 check-ins$/,
      week: /^Last 8 weeks · /,
    };
    for (const [period, caption] of Object.entries(captions)) {
      await press(renderer, `chart-period-${period}`);
      expect(hostText(renderer, 'activity-caption')).toMatch(caption);
      expect(
        hostNodes(renderer, `chart-period-${period}`)[0].props
          .accessibilityState,
      ).toEqual({ selected: true });
    }
  });

  it('switches between a line plot, bars, a heatmap and a histogram', async () => {
    const renderer = await renderWithRecords();
    for (const kind of ['line', 'heatmap', 'histogram', 'bar']) {
      await press(renderer, `chart-kind-${kind}`);
      expect(countHost(renderer, `chart-${kind}`)).toBe(1);
    }
    await press(renderer, 'chart-kind-histogram');
    expect(hostText(renderer, 'activity-caption')).toBe(
      'Check-in times · last 8 weeks',
    );
    expect(visibleText(renderer)).toContain('Check-ins per 2 hours');
  });

  it('says when the selected period has no check-ins', async () => {
    const renderer = await renderWithRecords([
      {
        ...historyItem,
        scanned_at: '2020-01-06T08:00:00.000Z',
        recorded_at: '2020-01-06T08:00:01.000Z',
      },
    ]);
    expect(countHost(renderer, 'chart-empty')).toBe(1);
  });

  /** Records made a minute ago, so they fall in the current period. */
  function recentRecords(): AttendanceHistoryItem[] {
    const when = new Date(Date.now() - 60_000).toISOString();
    return [
      { ...historyItem, id: '1', status: 'PRESENT', scanned_at: when },
      { ...historyItem, id: '2', status: 'PRESENT', scanned_at: when },
      { ...historyItem, id: '3', status: 'REVIEW_REQUIRED', scanned_at: when },
    ];
  }

  async function layOutChart(renderer: Renderer) {
    await ReactTestRenderer.act(async () => {
      renderer.root.findByProps({ testID: 'chart-plot' }).props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 150 } },
      });
    });
  }

  it('shows the exact reading of a tapped bar or heatmap column', async () => {
    for (const kind of ['bar', 'heatmap']) {
      const renderer = await renderWithRecords(recentRecords());
      await press(renderer, `chart-kind-${kind}`);
      await layOutChart(renderer);
      await press(renderer, 'chart-point-7');
      expect(hostText(renderer, 'chart-tooltip-title')).toMatch(/^Week of /);
      expect(hostText(renderer, 'chart-tooltip-Check-ins')).toBe('3');
      expect(hostText(renderer, 'chart-tooltip-Present')).toBe('2');
      expect(hostText(renderer, 'chart-tooltip-Under review')).toBe('1');
      expect(hostText(renderer, 'chart-tooltip-Rejected')).toBe('0');

      await press(renderer, 'chart-point-7');
      expect(countHost(renderer, 'chart-tooltip')).toBe(0);
    }
  });

  it('shows the check-ins of a tapped histogram bin', async () => {
    const renderer = await renderWithRecords(recentRecords());
    await press(renderer, 'chart-kind-histogram');
    await layOutChart(renderer);
    const bin = Math.floor(new Date(Date.now() - 60_000).getHours() / 2);
    await press(renderer, `chart-point-${bin}`);
    expect(hostText(renderer, 'chart-tooltip-Check-ins')).toBe('3');
  });

  it('plots present, under review and rejected curves with exact readings', async () => {
    const renderer = await renderWithRecords(recentRecords());
    await press(renderer, 'chart-kind-line');
    const legend = visibleText(renderer);
    for (const label of [
      'All check-ins',
      'Present',
      'Under review',
      'Rejected',
    ]) {
      expect(legend).toContain(label);
    }
    await layOutChart(renderer);
    // 52 weeks of history; the latest week is the last point.
    await press(renderer, 'chart-point-51');
    expect(hostText(renderer, 'chart-tooltip-Present')).toBe('2');
    expect(hostText(renderer, 'chart-tooltip-Under review')).toBe('1');
  });

  it('zooms the line chart in and out between scales', async () => {
    const renderer = await renderWithRecords(recentRecords());
    await press(renderer, 'chart-kind-line');
    const opening = hostText(renderer, 'line-range');

    await press(renderer, 'line-zoom-out');
    const wider = hostText(renderer, 'line-range');
    expect(wider).not.toBe(opening);

    // Zooming all the way out shows the whole year, then stops.
    for (let step = 0; step < 6; step += 1) {
      await press(renderer, 'line-zoom-out');
    }
    expect(
      hostNodes(renderer, 'line-zoom-out')[0].props.accessibilityState,
    ).toMatchObject({ disabled: true });

    for (let step = 0; step < 10; step += 1) {
      await press(renderer, 'line-zoom-in');
    }
    expect(
      hostNodes(renderer, 'line-zoom-in')[0].props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(hostText(renderer, 'line-range')).not.toBe(wider);
  });

  async function openFullView(screen: { width: number; height: number }) {
    const renderer = await renderWithRecords();
    await press(renderer, 'chart-expand');
    await ReactTestRenderer.act(async () => {
      renderer.root.findByProps({ testID: 'chart-full-view' }).props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, ...screen } },
      });
    });
    const page = StyleSheet.flatten(
      renderer.root.findByProps({ testID: 'chart-full-page' }).props.style,
    );
    return { renderer, page };
  }

  it('turns the full view to landscape on a portrait screen', async () => {
    const { page } = await openFullView({ width: 400, height: 800 });
    expect(page.transform).toEqual(
      expect.arrayContaining([{ rotate: '90deg' }]),
    );
    expect(page).toMatchObject({ width: 800, height: 400 });
  });

  it('does not rotate again when the screen is already landscape', async () => {
    const { page } = await openFullView({ width: 800, height: 400 });
    expect(page.transform).toBeUndefined();
    expect(page.flex).toBe(1);
  });

  it('opens a landscape full view that shares the same choices', async () => {
    const renderer = await renderWithRecords();
    await press(renderer, 'chart-expand');
    expect(countHost(renderer, 'chart-full-view')).toBe(1);

    await press(renderer, 'full-chart-kind-heatmap');
    await press(renderer, 'full-chart-period-month');
    await press(renderer, 'chart-full-close');
    expect(countHost(renderer, 'chart-full-view')).toBe(0);
    expect(countHost(renderer, 'chart-heatmap')).toBe(1);
    expect(hostText(renderer, 'activity-caption')).toMatch(
      /^Last 12 months · /,
    );
  });
});

describe('history', () => {
  async function openHistory(records: AttendanceHistoryItem[]) {
    getHistory.mockResolvedValue(historyPage(records));
    const renderer = await renderDashboard();
    await press(renderer, 'dashboard-tab-history');
    return renderer;
  }

  function recordsShown(renderer: Renderer): string[] {
    return renderer.root
      .findAll(
        node =>
          typeof node.type === 'string' &&
          typeof node.props.testID === 'string' &&
          /^record-\d+$/.test(node.props.testID),
      )
      .map(node => node.props.testID as string);
  }

  it('shows five records a page, newest first, and pages through them', async () => {
    const renderer = await openHistory(manyRecords(12));
    expect(recordsShown(renderer)).toEqual([
      'record-100',
      'record-101',
      'record-102',
      'record-103',
      'record-104',
    ]);
    expect(hostText(renderer, 'history-range')).toBe('Showing 1–5 of 12');

    await press(renderer, 'history-pages-next');
    expect(recordsShown(renderer)[0]).toBe('record-105');
    expect(hostText(renderer, 'history-range')).toBe('Showing 6–10 of 12');
  });

  it('can show every record at once', async () => {
    const renderer = await openHistory(manyRecords(12));
    await press(renderer, 'history-view-all');
    expect(recordsShown(renderer)).toHaveLength(12);
    expect(countHost(renderer, 'history-pages')).toBe(0);
  });

  it('searches by course and filters by status', async () => {
    const renderer = await openHistory([
      ...manyRecords(4),
      { ...historyItem, id: '9' },
    ]);
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'history-search' })
        .props.onChangeText('net210');
    });
    expect(recordsShown(renderer)).toEqual(['record-101', 'record-103']);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'history-search' })
        .props.onChangeText('');
    });
    await press(renderer, 'history-status-REVIEW_REQUIRED');
    expect(recordsShown(renderer)).toEqual(['record-9']);
  });

  it('offers to clear filters when nothing matches', async () => {
    const renderer = await openHistory(manyRecords(3));
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'history-search' })
        .props.onChangeText('no such course');
    });
    expect(countHost(renderer, 'history-no-match')).toBe(1);
    await press(renderer, 'history-clear');
    expect(recordsShown(renderer)).toHaveLength(3);
  });

  it('opens a record with its hall and network names', async () => {
    const renderer = await openHistory([
      { ...historyItem, wifi_verified: true, wifi_network: 'Example-Campus' },
    ]);
    await press(renderer, 'record-9');
    expect(countHost(renderer, 'record-detail')).toBe(1);
    expect(hostText(renderer, 'record-detail-status')).toBe('Under review');
    expect(hostText(renderer, 'record-detail-hall')).toBe('Example Hall A');
    expect(hostText(renderer, 'record-detail-wifi')).toBe('Example-Campus');
    expect(visibleText(renderer)).not.toMatch(/\d+\.\d{4,}/);

    await press(renderer, 'record-detail-back');
    expect(countHost(renderer, 'record-detail')).toBe(0);
  });

  it('shares a picture of the record', async () => {
    const renderer = await openHistory([historyItem]);
    await press(renderer, 'record-9');
    await press(renderer, 'record-detail-share');
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ current: expect.anything() }),
      expect.objectContaining({ format: 'png', result: 'tmpfile' }),
    );
    expect(shareOpen).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'file:///cache/record.png',
        type: 'image/png',
        failOnCancel: false,
      }),
    );
    expect(countHost(renderer, 'record-detail-share-error')).toBe(0);
    expect(countHost(renderer, 'record-detail-share')).toBe(1);
  });

  it('explains when a record cannot be shared', async () => {
    shareOpen.mockRejectedValueOnce(new Error('No app can handle this'));
    const renderer = await openHistory([historyItem]);
    await press(renderer, 'record-9');
    await press(renderer, 'record-detail-share');
    expect(hostText(renderer, 'record-detail-share-error')).toBe(
      'This record could not be shared. Try again.',
    );
  });

  it('says when a record has no hall or verified network', async () => {
    const renderer = await openHistory([
      { ...historyItem, hall_name: null, wifi_network: null },
    ]);
    await press(renderer, 'record-9');
    expect(hostText(renderer, 'record-detail-hall')).toBe(
      'Not recorded for this session',
    );
    expect(hostText(renderer, 'record-detail-wifi')).toBe('Not verified');
  });
});

describe('profile', () => {
  it('slides in below the header and closes from the same icon', async () => {
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    expect(countHost(renderer, 'profile-screen')).toBe(1);
    expect(hostText(renderer, 'profile-name')).toBe(profile.fullname);
    expect(hostText(renderer, 'dashboard-screen-title')).toBe('Profile');
    expect(countHost(renderer, 'open-scan')).toBe(1);
    expect(visibleText(renderer)).toContain('Profile photos are coming soon');

    await press(renderer, 'open-profile');
    expect(countHost(renderer, 'profile-screen')).toBe(0);
    expect(hostText(renderer, 'dashboard-screen-title')).toBe('Dashboard');
  });

  it('switches and remembers the app theme', async () => {
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    await press(renderer, 'theme-deep-black');
    expect(useThemeStore.getState().themeId).toBe('deep-black');
    await press(renderer, 'theme-grantfox');
    expect(useThemeStore.getState().themeId).toBe('grantfox');
  });

  it('signs out from the profile', async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    useAuthStore.setState({ signOut });
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    await press(renderer, 'student-sign-out');
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

describe('device enrollment', () => {
  it('lets an existing account enroll when no active device is registered', async () => {
    getMyDevice.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: '32',
      platform: 'ANDROID',
      key_id: 'b'.repeat(64),
      status: 'ACTIVE',
    });
    registerDevice.mockResolvedValue(undefined);
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    expect(visibleText(renderer)).toContain('Register this phone');

    await press(renderer, 'register-existing-device');
    expect(registerDevice).toHaveBeenCalledWith(
      'signed-token',
      profile.matricule_number,
    );
    expect(visibleText(renderer)).toContain(
      'A biometric signing key is registered for this account.',
    );
  });

  it('repairs the Android key mapping using the server active key identifier', async () => {
    const renderer = await renderDashboard();
    expect(activateRegisteredKey).toHaveBeenCalledWith(
      profile.matricule_number,
      'a'.repeat(64),
    );
    await press(renderer, 'open-profile');
    expect(visibleText(renderer)).not.toContain(
      'Contact your administrator to verify device recovery or re-enrollment.',
    );
  });

  it('explains when the local key cannot be matched to the server', async () => {
    activateRegisteredKey.mockRejectedValue(new Error('No matching key'));
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    expect(visibleText(renderer)).toContain(
      'The server has an active biometric device for this account, but this phone could not find its matching secure key.',
    );
  });
});

describe('scan flow', () => {
  it('shows a how-to guide before opening the camera', async () => {
    const renderer = await renderDashboard();
    await press(renderer, 'open-scan');
    expect(countHost(renderer, 'scan-intro')).toBe(1);
    expect(countHost(renderer, 'qr-camera')).toBe(0);
    expect(requestLocation).not.toHaveBeenCalled();

    await press(renderer, 'scan-start');
    expect(requestLocation).toHaveBeenCalled();
    expect(countHost(renderer, 'scan-camera')).toBe(1);
    expect(countHost(renderer, 'qr-camera')).toBe(1);
  });

  it('also opens from the dashboard card', async () => {
    const renderer = await renderDashboard();
    await press(renderer, 'dashboard-scan');
    expect(countHost(renderer, 'scan-intro')).toBe(1);
  });

  it('cancels from the camera back to the guide, then closes', async () => {
    const renderer = await renderDashboard();
    await openCamera(renderer);
    await press(renderer, 'scan-cancel');
    expect(countHost(renderer, 'qr-camera')).toBe(0);
    expect(countHost(renderer, 'scan-intro')).toBe(1);

    await press(renderer, 'scan-close');
    expect(countHost(renderer, 'scan-flow')).toBe(0);
    expect(countHost(renderer, 'dashboard-tab')).toBe(1);
  });

  it('checks in, shows the server verdict, and reloads history', async () => {
    mockRunCheckIn.mockResolvedValue({
      kind: 'recorded',
      attendance: { ...historyItem, status: 'PRESENT', wifi_verified: true },
      presence: null,
      reconciled: false,
      timings: null,
    });
    const renderer = await renderDashboard();
    await openCamera(renderer);
    await scan(renderer);

    expect(mockRunCheckIn).toHaveBeenCalledWith(
      expect.objectContaining({
        rawQr: 'scanned.qr.value',
        accessToken: 'signed-token',
        matriculeNumber: profile.matricule_number,
      }),
    );
    expect(countHost(renderer, 'qr-camera')).toBe(0);
    expect(hostText(renderer, 'scan-outcome-title')).toBe('You’re checked in');
    expect(getHistory).toHaveBeenCalledTimes(2);

    await press(renderer, 'scan-done');
    expect(countHost(renderer, 'scan-flow')).toBe(0);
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
    await openCamera(renderer);
    await scan(renderer);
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
    await openCamera(renderer);
    await scan(renderer, 'qr');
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
    await openCamera(renderer);
    expect(countHost(renderer, 'qr-camera')).toBe(0);
    expect(countHost(renderer, 'camera-denied')).toBe(1);
    expect(visibleText(renderer)).toContain('Camera access is off');
    expect(requestLocation).not.toHaveBeenCalled();
  });

  it('warns that a check-in will need review when location is refused', async () => {
    requestLocation.mockResolvedValue('denied');
    const renderer = await renderDashboard();
    await openCamera(renderer);
    expect(countHost(renderer, 'location-notice')).toBe(1);
    expect(countHost(renderer, 'qr-camera')).toBe(1);
    expect(ensureLocationOn).not.toHaveBeenCalled();
  });

  it('asks to turn location on, and opens the camera once it is on', async () => {
    ensureLocationOn.mockResolvedValueOnce('off').mockResolvedValueOnce('on');
    const renderer = await renderDashboard();
    await openCamera(renderer);
    expect(ensureLocationOn).toHaveBeenCalledTimes(1);
    expect(countHost(renderer, 'location-off')).toBe(1);
    expect(countHost(renderer, 'qr-camera')).toBe(0);
    expect(visibleText(renderer)).toContain('Turn on location to check in');

    await press(renderer, 'location-enable');
    expect(ensureLocationOn).toHaveBeenCalledTimes(2);
    expect(countHost(renderer, 'location-off')).toBe(0);
    expect(countHost(renderer, 'qr-camera')).toBe(1);
  });

  it('offers the location settings page when location stays off', async () => {
    ensureLocationOn.mockResolvedValue('off');
    const renderer = await renderDashboard();
    await openCamera(renderer);
    await press(renderer, 'location-secondary');
    expect(openLocation).toHaveBeenCalledTimes(1);
    expect(countHost(renderer, 'qr-camera')).toBe(0);
  });

  it('does not block scanning when the location state cannot be determined', async () => {
    ensureLocationOn.mockResolvedValue('unknown');
    const renderer = await renderDashboard();
    await openCamera(renderer);
    expect(countHost(renderer, 'qr-camera')).toBe(1);
  });

  it('treats iOS Location Services being off as location off', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    requestLocation.mockResolvedValue('services_off');
    const renderer = await renderDashboard();
    await openCamera(renderer);
    expect(ensureLocationOn).not.toHaveBeenCalled();
    expect(countHost(renderer, 'location-off')).toBe(1);
    await press(renderer, 'location-enable');
    expect(openLocation).toHaveBeenCalledTimes(1);
  });

  it('closes the camera and explains a native camera failure', async () => {
    const renderer = await renderDashboard();
    await openCamera(renderer);
    await ReactTestRenderer.act(async () => {
      mockCameraProps.current!.onError(
        new Error('No default back Camera found!'),
      );
    });
    expect(countHost(renderer, 'qr-camera')).toBe(0);
    expect(hostText(renderer, 'camera-error')).toBe(
      'This phone has no back camera available for scanning.',
    );
    expect(mockRunCheckIn).not.toHaveBeenCalled();
  });
});

describe('hall survey test tool', () => {
  it('is hidden from ordinary student accounts', async () => {
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    expect(countHost(renderer, 'hall-survey-entry')).toBe(0);
    expect(countHost(renderer, 'open-hall-survey')).toBe(0);
  });

  it('lets the test account open the survey screen and come back', async () => {
    useAuthStore.setState({
      student: { ...profile, matricule_number: 'LMUI-26-0021' },
    });
    const renderer = await renderDashboard();
    await press(renderer, 'open-profile');
    expect(countHost(renderer, 'hall-survey-entry')).toBe(1);
    expect(visibleText(renderer)).toContain("Capture this hall's location");

    await press(renderer, 'open-hall-survey');
    expect(countHost(renderer, 'mock-hall-survey')).toBe(1);

    await press(renderer, 'mock-hall-survey');
    expect(countHost(renderer, 'mock-hall-survey')).toBe(0);
    expect(countHost(renderer, 'hall-survey-entry')).toBe(1);
  });
});
