import { ApiClientError, type AttendanceRecord } from './api';
import { BiometricDeviceError } from '../native/biometricAttendance';
import { createCheckInController, type CheckInDependencies } from './check-in';
import type { PresenceEvidence } from './presence-capture';
import {
  base64UrlFromAscii,
  base64UrlFromBytes,
} from '../config/test-base64url';

jest.mock('../native/biometricAttendance', () => {
  class MockBiometricDeviceError extends Error {
    readonly code: string;
    constructor(code: string) {
      super(`native:${code}`);
      this.code = code;
    }
  }
  return {
    BiometricDeviceError: MockBiometricDeviceError,
    signAttendanceNonce: jest.fn(),
  };
});
jest.mock('./presence-capture', () => ({ capturePresenceEvidence: jest.fn() }));

function encode(value: unknown): string {
  return base64UrlFromAscii(JSON.stringify(value));
}

function qrFor(
  sessionId = '44',
  jti = '3f2b8c1e-5d4a-4b6f-9e8d-7c6b5a4f3e2d',
): string {
  return [
    encode({ alg: 'EdDSA', typ: 'JWT', kid: 'qr-kid' }),
    encode({
      iss: 'powercode-attendance-api',
      aud: 'powercode-attendance',
      sub: sessionId,
      jti,
      iat: 1,
      exp: 21,
    }),
    base64UrlFromBytes(new Array(64).fill(1)),
  ].join('.');
}

const record: AttendanceRecord = {
  id: '9',
  session_id: '44',
  sync_mode: 'ONLINE_REALTIME',
  status: 'PRESENT',
  signature_verified: true,
  gps_verified: true,
  wifi_verified: true,
  scanned_at: '2026-12-01T08:00:00.000Z',
  recorded_at: '2026-12-01T08:00:01.000Z',
};

const presence: PresenceEvidence = {
  gps: { latitude: 4.1558, longitude: 9.2312, accuracyM: 5 },
  wifi: { connected: true, ssid: 'Test Campus', bssid: '02:11:22:33:44:55' },
  gpsStatus: 'captured',
  wifiStatus: 'captured',
};

const apiError = (status: number, code: string, message = code) =>
  new ApiClientError(status, code, message);

type MockDependencies = { [Key in keyof CheckInDependencies]: jest.Mock };

function setup(overrides: Partial<MockDependencies> = {}) {
  const deps: MockDependencies = {
    createChallenge: jest.fn().mockResolvedValue({
      challenge_id: '501',
      nonce: 'N'.repeat(43),
      expires_at: '2026-12-01T08:00:45.000Z',
    }),
    sign: jest.fn().mockResolvedValue({ signature: 'MEUCIQ==' }),
    verify: jest.fn().mockResolvedValue(record),
    getHistory: jest.fn().mockResolvedValue({
      items: [],
      pagination: { limit: 20, offset: 0, has_more: false },
    }),
    capturePresence: jest.fn().mockResolvedValue(presence),
    now: jest.fn(() => 0),
    ...overrides,
  };
  const controller = createCheckInController(
    deps as unknown as CheckInDependencies,
  );
  const run = (rawQr: unknown = qrFor(), onStage?: (stage: string) => void) =>
    controller.run({
      rawQr,
      accessToken: 'student-token',
      matriculeNumber: 'LMUI-26-0001',
      onStage,
    });
  return { deps, controller, run };
}

describe('online check-in', () => {
  it('runs QR -> challenge -> biometric -> verify and returns the server record', async () => {
    const stages: string[] = [];
    const { deps, run } = setup();

    const outcome = await run(qrFor(), stage => stages.push(stage));

    expect(outcome).toMatchObject({
      kind: 'recorded',
      attendance: record,
      reconciled: false,
    });
    expect(stages).toEqual([
      'requesting_challenge',
      'awaiting_biometric',
      'verifying',
    ]);
    expect(deps.createChallenge).toHaveBeenCalledWith('student-token', qrFor());
    expect(deps.sign).toHaveBeenCalledWith('N'.repeat(43), 'LMUI-26-0001');
    expect(deps.verify).toHaveBeenCalledWith('student-token', {
      challenge_id: '501',
      signature: 'MEUCIQ==',
      gps: presence.gps,
      wifi: presence.wifi,
    });
  });

  it('rejects a non-attendance QR code without calling the server', async () => {
    const { deps, run } = setup();
    await expect(run('https://example.test')).resolves.toMatchObject({
      kind: 'failed',
      code: 'INVALID_QR',
      action: 'rescan',
    });
    expect(deps.createChallenge).not.toHaveBeenCalled();
    expect(deps.capturePresence).not.toHaveBeenCalled();
  });

  it('allows only one check-in at a time', async () => {
    let release: (value: unknown) => void = () => undefined;
    const { controller, run } = setup({
      createChallenge: jest.fn(
        () => new Promise(resolve => (release = resolve)),
      ),
    });
    const first = run();
    expect(controller.isBusy()).toBe(true);
    await expect(run()).resolves.toEqual({ kind: 'busy' });
    release({ challenge_id: '501', nonce: 'N'.repeat(43), expires_at: 'x' });
    await expect(first).resolves.toMatchObject({ kind: 'recorded' });
    expect(controller.isBusy()).toBe(false);
  });

  it('refuses to resubmit a QR code whose verification was already sent', async () => {
    const { deps, run } = setup();
    await run();
    await expect(run()).resolves.toMatchObject({ code: 'QR_ALREADY_SCANNED' });
    expect(deps.createChallenge).toHaveBeenCalledTimes(1);
    await expect(
      run(qrFor('44', '4f2b8c1e-5d4a-4b6f-9e8d-7c6b5a4f3e2d')),
    ).resolves.toMatchObject({ kind: 'recorded' });
  });

  it('allows the same code again after a cancelled biometric prompt', async () => {
    const { deps, run } = setup();
    deps.sign.mockRejectedValueOnce(
      new BiometricDeviceError('BIOMETRIC_AUTHENTICATION_CANCELLED'),
    );
    await expect(run()).resolves.toMatchObject({ kind: 'cancelled' });
    expect(deps.verify).not.toHaveBeenCalled();
    await expect(run()).resolves.toMatchObject({ kind: 'recorded' });
  });

  it('reports online unavailable when the challenge times out', async () => {
    const { deps, run } = setup();
    deps.createChallenge.mockRejectedValueOnce(apiError(0, 'REQUEST_TIMEOUT'));
    await expect(run()).resolves.toMatchObject({
      kind: 'failed',
      code: 'ONLINE_UNAVAILABLE',
      action: 'retry',
    });
    expect(deps.sign).not.toHaveBeenCalled();
  });

  it.each([
    ['INVALID_QR_TOKEN', 400, 'INVALID_QR', 'rescan'],
    ['QR_TOKEN_EXPIRED', 409, 'QR_EXPIRED', 'rescan'],
    ['QR_TOKEN_ALREADY_USED', 409, 'QR_EXPIRED', 'rescan'],
    ['ACTIVE_DEVICE_REQUIRED', 403, 'DEVICE_NOT_REGISTERED', 'enroll'],
    ['SESSION_NOT_OPEN', 409, 'SESSION_CLOSED', 'none'],
    ['INVALID_TOKEN', 401, 'SESSION_EXPIRED', 'sign_in'],
    ['QR_SIGNING_UNAVAILABLE', 503, 'SERVER_ERROR', 'retry'],
  ])('maps challenge error %s', async (serverCode, status, code, action) => {
    const { deps, run } = setup();
    deps.createChallenge.mockRejectedValueOnce(
      apiError(status, serverCode, 'server says'),
    );
    await expect(run()).resolves.toMatchObject({
      kind: 'failed',
      code,
      action,
    });
  });

  it('reports an existing record from the challenge step', async () => {
    const { deps, run } = setup();
    deps.createChallenge.mockRejectedValueOnce(
      apiError(409, 'ATTENDANCE_ALREADY_RECORDED', 'Already recorded.'),
    );
    await expect(run()).resolves.toEqual({
      kind: 'already_recorded',
      message: 'Already recorded.',
    });
  });

  it.each([
    ['KEY_NOT_AVAILABLE', 'DEVICE_KEY_UNAVAILABLE'],
    ['KEY_INVALIDATED', 'DEVICE_KEY_UNAVAILABLE'],
    ['BIOMETRIC_TEMPORARILY_UNAVAILABLE', 'BIOMETRIC_FAILED'],
  ])('maps biometric error %s', async (nativeCode, code) => {
    const { deps, run } = setup();
    deps.sign.mockRejectedValueOnce(
      new BiometricDeviceError(nativeCode as never),
    );
    await expect(run()).resolves.toMatchObject({ kind: 'failed', code });
    expect(deps.verify).not.toHaveBeenCalled();
  });

  it('sends null evidence when presence capture throws', async () => {
    const { deps, run } = setup({
      capturePresence: jest.fn().mockRejectedValue(new Error('sensor')),
    });
    await run();
    expect(deps.verify).toHaveBeenCalledWith(
      'student-token',
      expect.objectContaining({ gps: null, wifi: null }),
    );
  });

  it('retries a lost verification once and accepts the server record', async () => {
    const { deps, run } = setup();
    deps.verify.mockRejectedValueOnce(apiError(0, 'NETWORK_ERROR'));
    await expect(run()).resolves.toMatchObject({
      kind: 'recorded',
      reconciled: false,
    });
    expect(deps.verify).toHaveBeenCalledTimes(2);
  });

  it('recovers the record from history when the retry finds the challenge used', async () => {
    const stages: string[] = [];
    const { deps, run } = setup();
    deps.verify
      .mockRejectedValueOnce(apiError(0, 'REQUEST_TIMEOUT'))
      .mockRejectedValueOnce(apiError(409, 'CHALLENGE_ALREADY_USED'));
    deps.getHistory.mockResolvedValueOnce({
      items: [
        {
          ...record,
          id: '3',
          session_id: '12',
          course_name: 'A',
          course_code: 'A1',
        },
        { ...record, course_name: 'B', course_code: 'B1' },
      ],
      pagination: { limit: 20, offset: 0, has_more: false },
    });

    await expect(
      run(qrFor(), stage => stages.push(stage)),
    ).resolves.toMatchObject({
      kind: 'recorded',
      reconciled: true,
      attendance: { id: '9', session_id: '44' },
    });
    expect(stages.at(-1)).toBe('confirming');
  });

  it('never claims a record that history does not show', async () => {
    const { deps, run } = setup();
    deps.verify.mockRejectedValue(apiError(0, 'REQUEST_TIMEOUT'));
    await expect(run()).resolves.toMatchObject({
      kind: 'failed',
      code: 'UNCONFIRMED',
    });
    expect(deps.verify).toHaveBeenCalledTimes(2);
  });

  it('treats an unreadable success reply as unconfirmed until history agrees', async () => {
    const { deps, run } = setup();
    deps.verify.mockRejectedValueOnce(apiError(200, 'INVALID_RESPONSE'));
    deps.getHistory.mockRejectedValueOnce(apiError(0, 'NETWORK_ERROR'));
    await expect(run()).resolves.toMatchObject({ code: 'UNCONFIRMED' });
    expect(deps.verify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['INVALID_ATTENDANCE_SIGNATURE', 401, 'SIGNATURE_REJECTED'],
    ['CHALLENGE_EXPIRED', 409, 'QR_EXPIRED'],
    ['SESSION_NOT_OPEN', 409, 'SESSION_CLOSED'],
    ['ACTIVE_DEVICE_REQUIRED', 403, 'DEVICE_NOT_REGISTERED'],
    ['AUTHENTICATION_REQUIRED', 401, 'SESSION_EXPIRED'],
  ])('maps verification error %s', async (serverCode, status, code) => {
    const { deps, run } = setup();
    deps.verify.mockRejectedValueOnce(apiError(status, serverCode));
    await expect(run()).resolves.toMatchObject({ kind: 'failed', code });
    expect(deps.getHistory).not.toHaveBeenCalled();
  });

  it('returns REVIEW_REQUIRED and REJECTED verdicts unchanged', async () => {
    for (const status of ['REVIEW_REQUIRED', 'REJECTED'] as const) {
      const { deps, run } = setup();
      deps.verify.mockResolvedValueOnce({ ...record, status });
      await expect(run()).resolves.toMatchObject({ attendance: { status } });
    }
  });
});
