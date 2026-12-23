import type { RequestHandler } from 'express';
import { HttpError } from '../../../middleware/http-error';
import type { StaffRole } from '../../identity/models/identity.model';
import { requireCampusWifiBaseline } from '../../attendance/models/campus-baseline';
import {
  closeAttendanceSession,
  createAttendanceSession,
  getOwnedSessionState,
} from '../models/sessions.model';
import {
  getQrSigningPublicKeys,
  issueQrToken,
  QrSigningConfigurationError,
} from '../models/qr-signing';
import { parseCreateSessionInput } from './session-input';

interface StaffPrincipal {
  staff_id: string;
  role: StaffRole;
}

function isStaffPrincipal(value: unknown): value is StaffPrincipal {
  if (typeof value !== 'object' || value === null || !('staff_id' in value) || !('role' in value)) {
    return false;
  }
  return (
    typeof value.staff_id === 'string' &&
    value.role === 'LECTURER'
  );
}

function parseSessionId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > 9_223_372_036_854_775_807n
  ) {
    throw new HttpError(400, 'INVALID_SESSION_ID', 'The session ID is invalid.');
  }
  return value;
}

function requireEmptyBody(value: unknown): void {
  if (
    value !== undefined &&
    (typeof value !== 'object' ||
      value === null ||
      Array.isArray(value) ||
      Object.keys(value).length !== 0)
  ) {
    throw new HttpError(400, 'INVALID_REQUEST_BODY', 'The request body must be empty.');
  }
}

export const createSession: RequestHandler = async (_request, response) => {
  const principal = response.locals.staffPrincipal;
  if (!isStaffPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid lecturer bearer token is required.',
    );
  }

  const input = parseCreateSessionInput(_request.body);
  const baseline = requireCampusWifiBaseline();
  const session = await createAttendanceSession(principal.staff_id, input, baseline);
  response.status(201).json({ session });
};

export const createQrToken: RequestHandler = async (request, response) => {
  const principal = response.locals.staffPrincipal;
  if (!isStaffPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid lecturer bearer token is required.',
    );
  }
  requireEmptyBody(request.body);

  const sessionId = parseSessionId(request.params.id);
  const session = await getOwnedSessionState(principal.staff_id, sessionId);
  if (!session) {
    throw new HttpError(404, 'SESSION_NOT_FOUND', 'The session was not found.');
  }
  if (session.status !== 'OPEN') {
    throw new HttpError(409, 'SESSION_NOT_OPEN', 'A QR token can only be issued for an open session.');
  }

  try {
    response
      .set('Cache-Control', 'no-store')
      .status(200)
      .json({ qr_token: issueQrToken(sessionId) });
  } catch (error) {
    if (!(error instanceof QrSigningConfigurationError)) throw error;
    throw new HttpError(
      503,
      'QR_SIGNING_UNAVAILABLE',
      'QR token issuance is unavailable until signing keys are configured.',
    );
  }
};

export const getQrSigningKeys: RequestHandler = (_request, response) => {
  try {
    response.status(200).json({ keys: getQrSigningPublicKeys() });
  } catch (error) {
    if (!(error instanceof QrSigningConfigurationError)) throw error;
    throw new HttpError(
      503,
      'QR_SIGNING_UNAVAILABLE',
      'QR verification keys are unavailable until signing keys are configured.',
    );
  }
};

export const closeSession: RequestHandler = async (request, response) => {
  const principal = response.locals.staffPrincipal;
  if (!isStaffPrincipal(principal)) {
    throw new HttpError(
      401,
      'AUTHENTICATION_REQUIRED',
      'A valid lecturer bearer token is required.',
    );
  }
  requireEmptyBody(request.body);

  const sessionId = parseSessionId(request.params.id);
  const session = await closeAttendanceSession(principal.staff_id, sessionId);
  if (session) {
    response.status(200).json({ session });
    return;
  }

  const existing = await getOwnedSessionState(principal.staff_id, sessionId);
  if (!existing) {
    throw new HttpError(404, 'SESSION_NOT_FOUND', 'The session was not found.');
  }
  throw new HttpError(409, 'SESSION_NOT_OPEN', 'The session has already been closed.');
};
