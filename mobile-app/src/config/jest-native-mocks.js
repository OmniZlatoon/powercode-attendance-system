/* global jest */
// Native camera, location, and network modules cannot load under Jest.
// Individual tests replace these with their own mocks when they need to
// drive behavior.

jest.mock('react-native-vision-camera', () => ({
  Camera: () => null,
  useCameraPermission: () => ({
    status: 'not-determined',
    hasPermission: false,
    canRequestPermission: true,
    requestPermission: jest.fn().mockResolvedValue(false),
  }),
}));

jest.mock('react-native-vision-camera-barcode-scanner', () => ({
  useBarcodeScannerOutput: () => ({}),
}));

jest.mock('react-native-geolocation-service', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: jest.fn(),
    requestAuthorization: jest.fn().mockResolvedValue('denied'),
  },
}));

// Preferences use MMKV (a native module); tests get an in-memory store.
jest.mock('react-native-mmkv', () => {
  const values = new Map();
  return {
    createMMKV: () => ({
      getString: key => values.get(key),
      set: (key, value) => values.set(key, String(value)),
    }),
  };
});

jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

// Capturing a view and opening the share sheet are native; tests check the
// calls.
jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn().mockResolvedValue('/cache/record.png'),
}));

jest.mock('react-native-share', () => ({
  __esModule: true,
  default: { open: jest.fn().mockResolvedValue({ success: true }) },
}));
