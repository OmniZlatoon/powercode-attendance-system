import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Camera } from 'react-native-vision-camera';
import { useBarcodeScannerOutput } from 'react-native-vision-camera-barcode-scanner';
import QrCameraView from './QrCameraView';

jest.mock('react-native-vision-camera', () => ({
  Camera: jest.fn(() => null),
}));

type ScannerOptions = {
  barcodeFormats: string[];
  onBarcodeScanned: (barcodes: unknown[]) => void;
  onError: (error: Error) => void;
};
const mockOutputs: { options: ScannerOptions; output: object }[] = [];
jest.mock('react-native-vision-camera-barcode-scanner', () => {
  const { useMemo } = require('react');
  return {
    useBarcodeScannerOutput: jest.fn((options: ScannerOptions) =>
      // Mirrors the plugin: memoized on the formats array identity.
      useMemo(() => {
        const output = { id: mockOutputs.length };
        mockOutputs.push({ options, output });
        return output;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- mirrors the plugin, which memoizes on the formats only
      }, [options.barcodeFormats]),
    ),
  };
});

const CameraMock = jest.mocked(Camera);
const scannerHook = jest.mocked(useBarcodeScannerOutput);

function lastCameraProps() {
  const calls = CameraMock.mock.calls;
  return calls[calls.length - 1][0] as unknown as Record<string, unknown> & {
    outputs: object[];
    onPreviewStarted: () => void;
    onError: (error: Error) => void;
  };
}

function qr(value: string) {
  return { format: 'qr-code', rawValue: value };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOutputs.length = 0;
});

async function render(
  props: Partial<React.ComponentProps<typeof QrCameraView>> = {},
) {
  const onScanned = jest.fn();
  const onError = jest.fn();
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  const element = (
    extra: Partial<React.ComponentProps<typeof QrCameraView>> = {},
  ) => (
    <QrCameraView
      isActive
      onError={onError}
      onScanned={onScanned}
      {...props}
      {...extra}
    />
  );
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(element());
  });
  return { renderer: renderer!, onScanned, onError, element };
}

it('opens the back camera natively instead of looking up a JS device', async () => {
  await render();
  expect(lastCameraProps().device).toBe('back');
  expect(lastCameraProps().isActive).toBe(true);
});

it('keeps one scanner output across re-renders so the session is not reconfigured', async () => {
  const { renderer, element } = await render();
  const firstOutputs = lastCameraProps().outputs;
  await ReactTestRenderer.act(async () => {
    renderer.update(element({ onScanned: jest.fn() }));
  });
  expect(mockOutputs).toHaveLength(1);
  expect(lastCameraProps().outputs).toBe(firstOutputs);
  expect(scannerHook.mock.calls[0][0].barcodeFormats).toEqual(['qr-code']);
});

it('shows a starting state until the preview is running', async () => {
  const { renderer } = await render();
  const text = () => JSON.stringify(renderer.toJSON());
  expect(text()).toContain('Starting camera');
  await ReactTestRenderer.act(async () => {
    lastCameraProps().onPreviewStarted();
  });
  expect(text()).not.toContain('Starting camera');
});

it('delivers only the first QR value from consecutive frames', async () => {
  const { onScanned } = await render();
  const { onBarcodeScanned } = mockOutputs[0].options;
  onBarcodeScanned([{ format: 'ean-13', rawValue: '123' }]);
  onBarcodeScanned([qr('first.token.value')]);
  onBarcodeScanned([qr('second.token.value')]);
  expect(onScanned).toHaveBeenCalledTimes(1);
  expect(onScanned).toHaveBeenCalledWith('first.token.value');
});

it('scans again after the camera is deactivated and reactivated', async () => {
  const { renderer, onScanned, element } = await render();
  mockOutputs[0].options.onBarcodeScanned([qr('a.b.c')]);
  await ReactTestRenderer.act(async () => {
    renderer.update(element({ isActive: false }));
  });
  await ReactTestRenderer.act(async () => {
    renderer.update(element({ isActive: true }));
  });
  mockOutputs[0].options.onBarcodeScanned([qr('d.e.f')]);
  expect(onScanned.mock.calls).toEqual([['a.b.c'], ['d.e.f']]);
});

it('reports camera and scanner failures through onError instead of throwing', async () => {
  const { onError } = await render();
  const failure = new Error('No default back Camera found!');
  lastCameraProps().onError(failure);
  mockOutputs[0].options.onError(failure);
  expect(onError).toHaveBeenCalledTimes(2);
});
