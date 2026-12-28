import {
  ApiClientError,
  ATTENDANCE_CHALLENGE_TIMEOUT_MS,
  createAttendanceChallenge,
  getAttendanceHistory,
  verifyOnlineAttendance,
  type AttendanceRecord,
} from './api';
import {
  BiometricDeviceError,
  signAttendanceNonce,
} from '../native/biometricAttendance';
import {
  capturePresenceEvidence,
  type PresenceEvidence,
} from './presence-capture';
import { parseAttendanceQr, type ScannedAttendanceQr } from './qr-token';

/**
 * Online check-in (FR-12 to FR-14): QR -> challenge (3 s abort) -> biometric
 * signature over the nonce bytes -> verification -> the server's verdict.
 *
 * The UI never shows attendance as recorded unless the server returned the
 * record, either directly or through the student's own history after a lost
 * response.
 */

export type CheckInStage =
  | 'requesting_challenge'
  | 'awaiting_biometric'
  | 'verifying'
  | 'confirming';

/** What the student can usefully do next. */
export type CheckInAction = 'rescan' | 'retry' | 'enroll' | 'sign_in' | 'none';

export type CheckInFailureCode =
  | 'INVALID_QR'
  | 'QR_ALREADY_SCANNED'
  | 'QR_EXPIRED'
  | 'ONLINE_UNAVAILABLE'
  | 'DEVICE_NOT_REGISTERED'
  | 'DEVICE_KEY_UNAVAILABLE'
  | 'SIGNATURE_REJECTED'
  | 'BIOMETRIC_FAILED'
  | 'SESSION_CLOSED'
  | 'SESSION_EXPIRED'
  | 'UNCONFIRMED'
  | 'SERVER_ERROR';

export type CheckInTimings = {
  challengeMs: number;
  biometricMs: number;
  verifyMs: number;
};

export type CheckInOutcome =
  | {
      kind: 'recorded';
      attendance: AttendanceRecord;
      presence: PresenceEvidence | null;
      /** True when the record was recovered from history after a lost reply. */
      reconciled: boolean;
      timings: CheckInTimings | null;
    }
  | { kind: 'already_recorded'; message: string }
  | { kind: 'cancelled'; message: string }
  | { kind: 'busy' }
  | {
      kind: 'failed';
      code: CheckInFailureCode;
      action: CheckInAction;
      message: string;
    };

export type CheckInDependencies = {
  createChallenge: typeof createAttendanceChallenge;
  verify: typeof verifyOnlineAttendance;
  getHistory: typeof getAttendanceHistory;
  sign: typeof signAttendanceNonce;
  capturePresence: () => Promise<PresenceEvidence>;
  now: () => number;
};

const defaultDependencies: CheckInDependencies = {
  createChallenge: createAttendanceChallenge,
  verify: verifyOnlineAttendance,
  getHistory: getAttendanceHistory,
  sign: signAttendanceNonce,
  capturePresence: capturePresenceEvidence,
  now: () => Date.now(),
};

const TRANSPORT_FAILURES = new Set(['REQUEST_TIMEOUT', 'NETWORK_ERROR']);
const AUTH_FAILURES = new Set([
  'AUTHENTICATION_REQUIRED',
  'INVALID_TOKEN',
  'STUDENT_ACCESS_REQUIRED',
]);

function failed(
  code: CheckInFailureCode,
  action: CheckInAction,
  message: string,
): CheckInOutcome {
  return { kind: 'failed', code, action, message };
}

const onlineUnavailable = failed(
  'ONLINE_UNAVAILABLE',
  'retry',
  `The attendance server did not respond within ${
    ATTENDANCE_CHALLENGE_TIMEOUT_MS / 1000
  } seconds. Move to a stronger connection and scan the next code. Nothing was recorded.`,
);

const sessionExpired = failed(
  'SESSION_EXPIRED',
  'sign_in',
  'Your sign-in has expired. Sign in again, then scan the next code.',
);

function isTransportFailure(error: unknown): boolean {
  return error instanceof ApiClientError && TRANSPORT_FAILURES.has(error.code);
}

function isAuthFailure(error: unknown): boolean {
  return error instanceof ApiClientError && AUTH_FAILURES.has(error.code);
}

function mapChallengeError(error: unknown): CheckInOutcome {
  if (!(error instanceof ApiClientError)) {
    return failed(
      'SERVER_ERROR',
      'retry',
      'Check-in could not start. Try again.',
    );
  }
  if (TRANSPORT_FAILURES.has(error.code)) return onlineUnavailable;
  if (AUTH_FAILURES.has(error.code)) return sessionExpired;
  switch (error.code) {
    case 'INVALID_QR_TOKEN':
      return failed('INVALID_QR', 'rescan', error.message);
    case 'QR_TOKEN_EXPIRED':
    case 'QR_TOKEN_ALREADY_USED':
      return failed('QR_EXPIRED', 'rescan', error.message);
    case 'ATTENDANCE_ALREADY_RECORDED':
      return { kind: 'already_recorded', message: error.message };
    case 'ACTIVE_DEVICE_REQUIRED':
      return failed('DEVICE_NOT_REGISTERED', 'enroll', error.message);
    case 'SESSION_NOT_OPEN':
    case 'SESSION_NOT_FOUND':
      return failed('SESSION_CLOSED', 'none', error.message);
    default:
      return failed('SERVER_ERROR', 'retry', error.message);
  }
}

function mapSigningError(error: unknown): CheckInOutcome {
  if (error instanceof BiometricDeviceError) {
    switch (error.code) {
      case 'BIOMETRIC_AUTHENTICATION_CANCELLED':
        return {
          kind: 'cancelled',
          message:
            'Check-in cancelled. Nothing was recorded. Scan the next code when you are ready.',
        };
      case 'KEY_NOT_AVAILABLE':
      case 'KEY_INVALIDATED':
        return failed('DEVICE_KEY_UNAVAILABLE', 'none', error.message);
      default:
        return failed('BIOMETRIC_FAILED', 'rescan', error.message);
    }
  }
  return failed(
    'BIOMETRIC_FAILED',
    'rescan',
    error instanceof Error
      ? error.message
      : 'Biometric confirmation failed. Try again.',
  );
}

export type CheckInRequest = {
  rawQr: unknown;
  accessToken: string;
  matriculeNumber: string;
  onStage?: (stage: CheckInStage) => void;
};

export type CheckInController = {
  readonly isBusy: () => boolean;
  run: (request: CheckInRequest) => Promise<CheckInOutcome>;
};

/**
 * Creates a controller that allows one check-in at a time and refuses a QR
 * code whose verification was already submitted, so repeated camera frames,
 * double taps, and retries cannot produce a second submission.
 */
export function createCheckInController(
  overrides: Partial<CheckInDependencies> = {},
): CheckInController {
  const deps = { ...defaultDependencies, ...overrides };
  let inFlight = false;
  const submittedTokenIds = new Set<string>();

  async function findRecordInHistory(
    accessToken: string,
    qr: ScannedAttendanceQr,
  ): Promise<AttendanceRecord | null | 'unavailable'> {
    try {
      const page = await deps.getHistory(accessToken, { limit: 20 });
      return page.items.find(item => item.session_id === qr.sessionId) ?? null;
    } catch {
      return 'unavailable';
    }
  }

  async function reconcile(
    accessToken: string,
    qr: ScannedAttendanceQr,
    presence: PresenceEvidence | null,
    alreadyRecordedMessage: string | null,
    onStage?: (stage: CheckInStage) => void,
  ): Promise<CheckInOutcome> {
    onStage?.('confirming');
    const found = await findRecordInHistory(accessToken, qr);
    if (found && found !== 'unavailable') {
      return {
        kind: 'recorded',
        attendance: found,
        presence,
        reconciled: true,
        timings: null,
      };
    }
    if (alreadyRecordedMessage) {
      return { kind: 'already_recorded', message: alreadyRecordedMessage };
    }
    return failed(
      'UNCONFIRMED',
      'none',
      'The server did not confirm this check-in. Open History to see whether it was recorded before scanning again.',
    );
  }

  async function verifyWithRecovery(
    accessToken: string,
    qr: ScannedAttendanceQr,
    input: Parameters<CheckInDependencies['verify']>[1],
    presence: PresenceEvidence | null,
    onStage?: (stage: CheckInStage) => void,
  ): Promise<{ outcome: CheckInOutcome } | { attendance: AttendanceRecord }> {
    const recover = (message: string | null) =>
      reconcile(accessToken, qr, presence, message, onStage);
    let error: unknown;
    // A transport failure leaves it unknown whether the server saw the
    // request. Retrying once is safe: the challenge is single-use, so a
    // duplicate is refused with CHALLENGE_ALREADY_USED and then reconciled.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return { attendance: await deps.verify(accessToken, input) };
      } catch (attemptError) {
        error = attemptError;
        if (!isTransportFailure(attemptError)) break;
      }
    }

    if (isTransportFailure(error)) return { outcome: await recover(null) };
    if (isAuthFailure(error)) return { outcome: sessionExpired };
    if (!(error instanceof ApiClientError))
      return { outcome: await recover(null) };
    switch (error.code) {
      // The request may have been applied: ask the server what it recorded.
      case 'CHALLENGE_ALREADY_USED':
      case 'INVALID_RESPONSE':
        return { outcome: await recover(null) };
      case 'ATTENDANCE_ALREADY_RECORDED':
        return { outcome: await recover(error.message) };
      case 'INVALID_ATTENDANCE_SIGNATURE':
        return {
          outcome: failed(
            'SIGNATURE_REJECTED',
            'none',
            'The server did not accept this phone’s signature. Your registered device key may have changed; contact your administrator.',
          ),
        };
      case 'CHALLENGE_EXPIRED':
        return {
          outcome: failed(
            'QR_EXPIRED',
            'rescan',
            'The check-in took too long and expired. Scan the current code again.',
          ),
        };
      case 'CHALLENGE_NOT_FOUND':
        return { outcome: failed('QR_EXPIRED', 'rescan', error.message) };
      case 'ACTIVE_DEVICE_REQUIRED':
        return {
          outcome: failed('DEVICE_NOT_REGISTERED', 'enroll', error.message),
        };
      case 'SESSION_NOT_OPEN':
      case 'SESSION_NOT_FOUND':
        return { outcome: failed('SESSION_CLOSED', 'none', error.message) };
      default:
        return { outcome: failed('SERVER_ERROR', 'rescan', error.message) };
    }
  }

  async function runCheckIn({
    rawQr,
    accessToken,
    matriculeNumber,
    onStage,
  }: CheckInRequest): Promise<CheckInOutcome> {
    const qr = parseAttendanceQr(rawQr);
    if (!qr) {
      return failed(
        'INVALID_QR',
        'rescan',
        'This is not an attendance QR code. Scan the code shown by your lecturer.',
      );
    }
    if (submittedTokenIds.has(qr.tokenId)) {
      return failed(
        'QR_ALREADY_SCANNED',
        'rescan',
        'This code was already used. Wait for the code on the screen to change, then scan again.',
      );
    }

    // Presence is captured at scan time, in parallel with the challenge, so
    // that it does not add to the check-in time.
    const presencePromise = deps
      .capturePresence()
      .catch((): PresenceEvidence | null => null);

    onStage?.('requesting_challenge');
    const challengeStartedAt = deps.now();
    let challenge;
    try {
      challenge = await deps.createChallenge(accessToken, qr.token);
    } catch (error) {
      return mapChallengeError(error);
    }
    const challengeMs = deps.now() - challengeStartedAt;

    onStage?.('awaiting_biometric');
    const biometricStartedAt = deps.now();
    let signature: string;
    try {
      signature = (await deps.sign(challenge.nonce, matriculeNumber)).signature;
    } catch (error) {
      return mapSigningError(error);
    }
    const biometricMs = deps.now() - biometricStartedAt;

    const presence = await presencePromise;
    onStage?.('verifying');
    submittedTokenIds.add(qr.tokenId);
    const verifyStartedAt = deps.now();
    const result = await verifyWithRecovery(
      accessToken,
      qr,
      {
        challenge_id: challenge.challenge_id,
        signature,
        gps: presence?.gps ?? null,
        wifi: presence?.wifi ?? null,
      },
      presence,
      onStage,
    );
    if ('outcome' in result) return result.outcome;
    return {
      kind: 'recorded',
      attendance: result.attendance,
      presence,
      reconciled: false,
      timings: {
        challengeMs,
        biometricMs,
        verifyMs: deps.now() - verifyStartedAt,
      },
    };
  }

  return {
    isBusy: () => inFlight,
    run: async request => {
      if (inFlight) return { kind: 'busy' };
      inFlight = true;
      try {
        return await runCheckIn(request);
      } finally {
        inFlight = false;
      }
    },
  };
}
