import { HttpError } from '../../../middleware/http-error';
import { isCidrSyntaxValid } from '../../attendance/models/campus-baseline';

export interface CreateSessionInput {
  course_id: string;
  room_lat: number;
  room_lng: number;
  geofence_radius_m: number;
  wifi_subnet: string;
}

const MAX_POSTGRES_BIGINT = 9_223_372_036_854_775_807n;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCourseId(value: unknown): string | null {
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
  const allowedFields = [
    'course_id',
    'room_lat',
    'room_lng',
    'geofence_radius_m',
    'wifi_subnet',
  ];
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !allowedFields.includes(key))
  ) {
    throw new HttpError(400, 'INVALID_SESSION_INPUT', 'The session request is invalid.');
  }

  const courseId = parseCourseId(value.course_id);
  const roomLat = value.room_lat;
  const roomLng = value.room_lng;
  const radius = value.geofence_radius_m;
  const wifiSubnet = value.wifi_subnet;

  if (
    !courseId ||
    typeof roomLat !== 'number' ||
    !Number.isFinite(roomLat) ||
    roomLat < -90 ||
    roomLat > 90 ||
    typeof roomLng !== 'number' ||
    !Number.isFinite(roomLng) ||
    roomLng < -180 ||
    roomLng > 180 ||
    typeof radius !== 'number' ||
    !Number.isInteger(radius) ||
    radius < 30 ||
    radius > 50 ||
    typeof wifiSubnet !== 'string' ||
    !isCidrSyntaxValid(wifiSubnet)
  ) {
    throw new HttpError(400, 'INVALID_SESSION_INPUT', 'The session request is invalid.');
  }

  return {
    course_id: courseId,
    room_lat: roomLat,
    room_lng: roomLng,
    geofence_radius_m: radius,
    wifi_subnet: wifiSubnet,
  };
}
