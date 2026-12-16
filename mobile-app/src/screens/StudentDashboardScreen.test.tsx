import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import StudentDashboardScreen from './StudentDashboardScreen';
import { useAuthStore } from '../state/authStore';
import type { StudentProfile } from '../services/api';
import { colors } from '../theme';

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
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
  });
  const content = visibleText(renderer!);
  expect(content).toContain('DEMO PREVIEW');
  expect(content).toContain('Camera scanning is not connected');
  expect(content).toContain('Sample queue data');
  expect(content).toContain('No campus sync');
  expect(content).toContain('Recent examples');
  expect(content).toContain('Demo record');
});

it('uses Material Icons and changes tabs when the horizontal pager is swiped', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <StudentDashboardScreen />
      </SafeAreaProvider>,
    );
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
