import { performance } from 'node:perf_hooks';
import type { RequestHandler, Response } from 'express';
import { HttpError } from '../../../middleware/http-error';
import { notImplemented } from '../../../middleware/not-implemented.controller';
import {
  QrSigningConfigurationError,
  QrTokenVerificationError,
  verifyQrToken,
  type VerifiedQrToken,
} from '../../sessions/models/qr-signing';
import {
  auditAttendanceEvent,
  createOnlineAttendanceChallenge,
  verifyOnlineAttendance,
} from '../models/attendance-verification.model';
import { requireCampusWifiBaseline } from '../models/campus-baseline';
import { pool } from '../../../db/pool';
import { listStudentAttendanceHistory } from '../models/attendance-history.model';
import {
  parseAttendanceChallengeInput,
  parseHistoryPagination,
  parseOnlineVerificationInput,
} from './attendance-input';

/**
 * Reports the server-side processing time so clients can separate network
 * latency from server latency when measuring the <3 s online target (NFR-06).
 */
function setServerTiming(response: Response, startedAt: number): void {
  response.set('Server-Timing', `app;dur=${(performance.now() - startedAt).toFixed(1)}`);
}

/** Planned attendance operations that still return an explicit 501. */
export { notImplemented as handleAttendanceRequest };

function requireStudentMatricule(value: unknown): string {
  if (
    typeof value === 'object' &&
    value !== null &&
    'matricule_number' in value &&
    typeof value.matricule_number === 'string'
  ) {
    return value.matricule_number;
  }
  throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'A valid student bearer token is required.');
}

const qrFailures = {
  MALFORMED: {
    status: 400,
    code: 'INVALID_QR_TOKEN',
    message: 'This is not a valid attendance QR code.',
  },
  INVALID_SIGNATURE: {
    status: 400,
    code: 'INVALID_QR_TOKEN',
    message: 'This is not a valid attendance QR code.',
  },
  EXPIRED: {
    status: 409,
    code: 'QR_TOKEN_EXPIRED',
    message: 'This QR code has expired. Scan the current code on the screen.',
  },
} as const;

export const createAttendanceChallenge: RequestHandler = async (request, response) => {
  const startedAt = performance.now();
  const matriculeNumber = requireStudentMatricule(response.locals.studentPrincipal);
  const input = parseAttendanceChallengeInput(request.body);

  let qrToken: VerifiedQrToken;
  try {
    qrToken = verifyQrToken(input.qr_token);
  } catch (error) {
    if (error instanceof QrSigningConfigurationError) {
      throw new HttpError(
        503,
        'QR_SIGNING_UNAVAILABLE',
        'Attendance check-in is unavailable until QR signing keys are configured.',
      );
    }
    if (!(error instanceof QrTokenVerificationError)) throw error;
    if (error.reason !== 'MALFORMED') {
      await auditAttendanceEvent(pool, {
        matriculeNumber,
        eventType: 'ATTENDANCE_CHALLENGE',
        outcome: 'FAILURE',
        reasonCode: error.reason === 'EXPIRED' ? 'QR_EXPIRED' : 'QR_INVALID_SIGNATURE',
        metadata: {},
      });
    }
    const failure = qrFailures[error.reason];
    throw new HttpError(failure.status, failure.code, failure.message);
  }

  const challenge = await createOnlineAttendanceChallenge(matriculeNumber, qrToken);
  setServerTiming(response, startedAt);
  response.set('Cache-Control', 'no-store').status(201).json(challenge);
};

export const verifyAttendance: RequestHandler = async (request, response) => {
  const startedAt = performance.now();
  const matriculeNumber = requireStudentMatricule(response.locals.studentPrincipal);
  if (
    typeof request.body === 'object' &&
    request.body !== null &&
    request.body.sync_mode === 'OFFLINE_CAMPUS_SYNC'
  ) {
    // The campus-network gate has already run; offline bundle verification
    // is delivered in Wave 4.
    notImplemented(request, response);
    return;
  }

  const input = parseOnlineVerificationInput(request.body);
  const baseline = requireCampusWifiBaseline();
  const attendance = await verifyOnlineAttendance(matriculeNumber, input, request.ip, baseline);
  setServerTiming(response, startedAt);
  response.set('Cache-Control', 'no-store').status(201).json({ attendance });
};

/** Returns the authenticated student's own attendance records (FR-21). */
export const getAttendanceHistory: RequestHandler = async (request, response) => {
  const matriculeNumber = requireStudentMatricule(response.locals.studentPrincipal);
  const { limit, offset } = parseHistoryPagination(request.query);
  const page = await listStudentAttendanceHistory(matriculeNumber, limit, offset);
  response
    .set('Cache-Control', 'no-store')
    .status(200)
    .json({ items: page.items, pagination: { limit, offset, has_more: page.has_more } });
};
