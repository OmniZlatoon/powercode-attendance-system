import type { RequestHandler } from 'express';
import { HttpError } from '../../../middleware/http-error';
import type { StaffRole } from '../../identity/models/identity.model';
import { requireCampusWifiBaseline } from '../../attendance/models/campus-baseline';
import { createAttendanceSession } from '../models/sessions.model';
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
