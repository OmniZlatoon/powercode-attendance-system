import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { BackHandler, Platform, Share, Text } from 'react-native';
import Geolocation from 'react-native-geolocation-service';
import NetInfo from '@react-native-community/netinfo';
import HallSurveyScreen from './HallSurveyScreen';
import {
  ensureLocationServicesOn,
  requestLocationPermission,
} from '../services/presence-capture';

jest.mock('react-native-safe-area-context', () => {
  const ReactRuntime = require('react');
  const Native = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: { children: unknown }) =>
      ReactRuntime.createElement(Native.View, props, children),
  };
});

jest.mock('react-native-geolocation-service', () => ({
  __esModule: true,
  default: {
    watchPosition: jest.fn(),
    clearWatch: jest.fn(),
  },
}));

jest.mock('../services/presence-capture', () => ({
  ...jest.requireActual('../services/presence-capture'),
  configureNetInfo: jest.fn(),
  ensureLocationServicesOn: jest.fn(),
  openLocationSettings: jest.fn(),
  requestLocationPermission: jest.fn(),
}));

const watchPosition = jest.mocked(Geolocation.watchPosition);
const clearWatch = jest.mocked(Geolocation.clearWatch);
const requestLocation = jest.mocked(requestLocationPermission);
const ensureLocationOn = jest.mocked(ensureLocationServicesOn);
const addNetInfoListener = jest.mocked(NetInfo.addEventListener);

type Success = Parameters<typeof Geolocation.watchPosition>[0];
type Failure = NonNullable<Parameters<typeof Geolocation.watchPosition>[1]>;
let onPosition: Success;
let onError: Failure;
let onNetInfo: (state: unknown) => void;

function position(latitude: number, longitude: number, accuracy = 20) {
  return {
    coords: {
      latitude,
      longitude,
      accuracy,
      altitude: null,
      heading: null,
      speed: null,
    },
    timestamp: Date.now(),
    provider: 'network' as const,
  };
}

async function renderScreen(onBack = jest.fn()) {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<HallSurveyScreen onBack={onBack} />);
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  return renderer!;
}

function visibleText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join(' ');
}

function textOf(renderer: ReactTestRenderer.ReactTestRenderer, testID: string) {
  const [node] = renderer.root.findAll(
    candidate =>
      candidate.props.testID === testID && typeof candidate.type === 'string',
  );
  return node.props.children;
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: 'android',
  });
  requestLocation.mockResolvedValue('granted');
  ensureLocationOn.mockResolvedValue('on');
  watchPosition.mockImplementation((success, failure) => {
    onPosition = success;
    onError = failure!;
    return 7;
  });
  addNetInfoListener.mockImplementation(listener => {
    onNetInfo = listener as (state: unknown) => void;
    return jest.fn();
  });
});

it('averages live readings into a hall centre', async () => {
  const renderer = await renderScreen();
  expect(watchPosition).toHaveBeenCalledWith(
    expect.any(Function),
    expect.any(Function),
    expect.objectContaining({ enableHighAccuracy: true, distanceFilter: 0 }),
  );

  await ReactTestRenderer.act(async () => {
    onPosition(position(4.000001, 9.000001));
    onPosition(position(4.000003, 9.000003));
  });
  expect(textOf(renderer, 'hall-survey-latitude')).toBe('4.000002');
  expect(textOf(renderer, 'hall-survey-longitude')).toBe('9.000002');
  expect(textOf(renderer, 'hall-survey-stability')).toBe('Hold still…');

  await ReactTestRenderer.act(async () => {
    for (let index = 0; index < 3; index += 1) {
      onPosition(position(4.000002, 9.000002));
    }
  });
  expect(textOf(renderer, 'hall-survey-stability')).toBe('Stable');
  expect(visibleText(renderer)).toContain('Wi-Fi / cell network');

  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({ testID: 'hall-survey-reset' }).props.onPress();
  });
  expect(visibleText(renderer)).toContain('Waiting for the first reading');
});

it('shows the Wi-Fi details for the network table', async () => {
  const renderer = await renderScreen();
  await ReactTestRenderer.act(async () => {
    onNetInfo({
      type: 'wifi',
      isConnected: true,
      details: {
        ssid: '"Example Hall"',
        bssid: '02:AA:BB:CC:DD:EE',
        ipAddress: '192.0.2.57',
        subnet: '255.255.255.0',
      },
    });
  });
  const text = visibleText(renderer);
  expect(text).toContain('Example Hall');
  expect(text).toContain('02:aa:bb:cc:dd:ee');
  expect(text).toContain('192.0.2.0/24');
});

it('warns when the phone is not on Wi-Fi', async () => {
  const renderer = await renderScreen();
  await ReactTestRenderer.act(async () => {
    onNetInfo({ type: 'cellular', isConnected: true, details: null });
  });
  expect(visibleText(renderer)).toContain('Not connected to Wi-Fi');
});

it('shares the averaged readings', async () => {
  const shareSpy = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  const renderer = await renderScreen();
  await ReactTestRenderer.act(async () => {
    onPosition(position(4.5, 9.5));
  });
  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({ testID: 'hall-survey-share' }).props.onPress();
  });
  expect(shareSpy).toHaveBeenCalledWith({
    message: expect.stringContaining('Latitude: 4.500000'),
  });
  shareSpy.mockRestore();
});

it('explains a denied permission and does not watch location', async () => {
  requestLocation.mockResolvedValue('denied');
  const renderer = await renderScreen();
  expect(watchPosition).not.toHaveBeenCalled();
  expect(visibleText(renderer)).toContain('Location permission is off');

  requestLocation.mockResolvedValue('granted');
  await ReactTestRenderer.act(async () => {
    await renderer.root
      .findByProps({ testID: 'hall-survey-retry' })
      .props.onPress();
  });
  expect(watchPosition).toHaveBeenCalledTimes(1);
});

it('asks for location to be turned on', async () => {
  ensureLocationOn.mockResolvedValue('off');
  const renderer = await renderScreen();
  expect(watchPosition).not.toHaveBeenCalled();
  expect(visibleText(renderer)).toContain('Location is turned off');
});

it('stops watching when location is switched off mid-survey', async () => {
  const renderer = await renderScreen();
  await ReactTestRenderer.act(async () => {
    onError({ code: 2, message: 'Location services off' });
  });
  expect(clearWatch).toHaveBeenCalledWith(7);
  expect(visibleText(renderer)).toContain('Location is turned off');
});

it('goes back from the header and the hardware back button, then stops watching', async () => {
  const onBack = jest.fn();
  const backListeners: Array<() => boolean> = [];
  const backSpy = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, listener) => {
      backListeners.push(listener as () => boolean);
      return { remove: jest.fn() };
    });
  const renderer = await renderScreen(onBack);

  await ReactTestRenderer.act(async () => {
    renderer.root.findByProps({ testID: 'hall-survey-back' }).props.onPress();
  });
  expect(backListeners[backListeners.length - 1]()).toBe(true);
  expect(onBack).toHaveBeenCalledTimes(2);

  await ReactTestRenderer.act(async () => {
    renderer.unmount();
  });
  expect(clearWatch).toHaveBeenCalledWith(7);
  backSpy.mockRestore();
});
