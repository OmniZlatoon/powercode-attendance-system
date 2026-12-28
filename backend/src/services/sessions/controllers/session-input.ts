import { HttpError } from '../../../middleware/http-error';

/**
 * A lecturer opens a session by choosing a course and a lecture hall. The
 * hall's centre point and geofence radius are filled in by the server from
 * `campus.lecture_halls`, so a lecturer cannot widen or move a geofence.
 */
export interface CreateSessionInput {
  course_id: string;
  hall_id: string;
}

const MAX_POSTGRES_BIGINT = 9_223_372_036_854_775_807n;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseDecimalId(value: unknown): string | null {
  const text =
    typeof value === 'string'
      ? value
      : typeof value === 'number' && Number.isSafeInteger(value)
        ? String(value)
        : null;
  if (!text || !/^[1-9]\d{0,18}$/.test(text)) return null;

  const parsed = BigInt(text);
  return parsed <= MAX_POSTGRES_BIGINT ? text : null;
}

export function parseCreateSessionInput(value: unknown): CreateSessionInput {
  const allowedFields = ['course_id', 'hall_id'];
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !allowedFields.includes(key))
  ) {
    throw new HttpError(
      400,
      'INVALID_SESSION_INPUT',
      'Send only course_id and hall_id. The hall supplies the location and geofence.',
    );
  }

  const courseId = parseDecimalId(value.course_id);
  const hallId = parseDecimalId(value.hall_id);
  if (!courseId || !hallId) {
    throw new HttpError(
      400,
      'INVALID_SESSION_INPUT',
      'Valid course_id and hall_id are required.',
    );
  }

  return { course_id: courseId, hall_id: hallId };
}
