import { MOBILE_API_ORIGIN } from '@env';
import { getApiOrigin, isNgrokHostname } from './api-origin';

export const API_BASE_URL = MOBILE_API_ORIGIN?.trim()
  ? `${MOBILE_API_ORIGIN.trim().replace(/\/+$/, '')}/api`
  : '';
const API_TIMEOUT_MS = 15_000;
/**
 * SRS FR-13 / NFR-07: an online challenge that is not issued within 3 s is
 * abandoned so the student is not left waiting; Wave 4 adds the offline path.
 */
export const ATTENDANCE_CHALLENGE_TARGET_MS = 3_000;
export const ATTENDANCE_CHALLENGE_TIMEOUT_MS = ATTENDANCE_CHALLENGE_TARGET_MS;

export type ApiHealth = {
  status: 'ok';
  service: string;
};

export type Department = {
  dept_id: string;
  dept_name: string;
};

export type StudentLevel = 200 | 300 | 400 | 600;

export type StudentProfile = {
  matricule_number: string;
  fullname: string;
  email: string;
  department_id: string;
  department_name: string;
  level: StudentLevel;
};

export type StudentRegistrationInput = {
  fullname: string;
  email: string;
  password: string;
  department_id: string;
  level: StudentLevel;
};

export type StudentSession = {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  student: StudentProfile;
};

export type DeviceEnrollmentChallenge = {
  challenge_id: string;
  challenge: string;
  expires_at: string;
};

export type StudentBiometricLoginChallenge = {
  challenge_id: string;
  challenge: string;
  expires_at: string;
};

export type StudentBiometricLoginInput = {
  matricule_number: string;
  challenge_id: string;
  challenge: string;
  proof_signature: string;
};

export type DevicePlatform = 'ANDROID' | 'IOS';

export type BiometricDeviceRegistrationInput = {
  challenge_id: string;
  challenge: string;
  platform: DevicePlatform;
  key_id: string;
  public_key_format: 'SPKI_DER_BASE64';
  public_key: string;
  proof_signature: string;
};

export type BiometricDevice = {
  id: string;
  platform: DevicePlatform;
  key_id: string;
  status: 'ACTIVE';
};

export type QrSigningPublicKey = {
  kid: string;
  kty: 'OKP';
  crv: 'Ed25519';
  x: string;
  alg: 'EdDSA';
  use: 'sig';
};

export type AttendanceStatus = 'PRESENT' | 'REVIEW_REQUIRED' | 'REJECTED';

export type AttendanceSyncMode =
  | 'ONLINE_REALTIME'
  | 'OFFLINE_CAMPUS_SYNC'
  | 'MANUAL_EXCEPTION';

export type AttendanceChallenge = {
  challenge_id: string;
  nonce: string;
  expires_at: string;
};

export type GpsEvidence = {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
};

export type WifiEvidence = {
  connected: boolean;
  ssid: string | null;
  bssid: string | null;
};

export type OnlineAttendanceVerificationInput = {
  challenge_id: string;
  signature: string;
  gps: GpsEvidence | null;
  wifi: WifiEvidence | null;
};

export type AttendanceRecord = {
  id: string;
  session_id: string;
  sync_mode: AttendanceSyncMode;
  status: AttendanceStatus;
  signature_verified: boolean;
  gps_verified: boolean | null;
  wifi_verified: boolean | null;
  scanned_at: string | null;
  recorded_at: string;
};

export type AttendanceHistoryItem = AttendanceRecord & {
  course_name: string;
  course_code: string;
  /** The session's lecture hall; null for sessions opened before halls. */
  hall_name: string | null;
  /** The approved campus network that verified the scan, if one did. */
  wifi_network: string | null;
};

export type AttendanceHistoryPage = {
  items: AttendanceHistoryItem[];
  pagination: { limit: number; offset: number; has_more: boolean };
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export function resolveApiBaseUrl(origin: string | undefined): string {
  const invalidConfiguration = () =>
    new ApiClientError(
      0,
      'API_CONFIGURATION_ERROR',
      'No API address was found. Run `ngrok http 4000`, then restart Metro with `npm start -- --reset-cache` so the tunnel is detected.',
    );
  const value = origin?.trim();
  if (!value) {
    throw invalidConfiguration();
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalidConfiguration();
  }

  const isLoopback = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(
    url.hostname,
  );
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !isLoopback)
  ) {
    throw invalidConfiguration();
  }

  return `${url.origin}/api`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStudentLevel(value: unknown): value is StudentLevel {
  return value === 200 || value === 300 || value === 400 || value === 600;
}

function parseDepartment(value: unknown): Department | null {
  if (
    !isRecord(value) ||
    typeof value.dept_id !== 'string' ||
    !/^[1-9]\d*$/.test(value.dept_id) ||
    typeof value.dept_name !== 'string' ||
    !value.dept_name.trim()
  ) {
    return null;
  }
  return { dept_id: value.dept_id, dept_name: value.dept_name };
}

function parseStudentProfile(value: unknown): StudentProfile | null {
  if (
    !isRecord(value) ||
    'password' in value ||
    typeof value.matricule_number !== 'string' ||
    !/^LMUI-\d{2}-\d{4}$/.test(value.matricule_number) ||
    typeof value.fullname !== 'string' ||
    typeof value.email !== 'string' ||
    typeof value.department_id !== 'string' ||
    !/^[1-9]\d*$/.test(value.department_id) ||
    typeof value.department_name !== 'string' ||
    !isStudentLevel(value.level)
  ) {
    return null;
  }
  return {
    matricule_number: value.matricule_number,
    fullname: value.fullname,
    email: value.email,
    department_id: value.department_id,
    department_name: value.department_name,
    level: value.level,
  };
}

function parseDeviceEnrollmentChallenge(
  value: unknown,
): DeviceEnrollmentChallenge | null {
  if (
    !isRecord(value) ||
    typeof value.challenge_id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value.challenge_id,
    ) ||
    typeof value.challenge !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value.challenge) ||
    typeof value.expires_at !== 'string' ||
    !Number.isFinite(Date.parse(value.expires_at))
  ) {
    return null;
  }
  return {
    challenge_id: value.challenge_id,
    challenge: value.challenge,
    expires_at: value.expires_at,
  };
}

function parseStudentSession(value: unknown): StudentSession | null {
  if (
    !isRecord(value) ||
    typeof value.access_token !== 'string' ||
    !value.access_token ||
    value.token_type !== 'Bearer' ||
    typeof value.expires_in !== 'number' ||
    !Number.isFinite(value.expires_in) ||
    value.expires_in <= 0
  ) {
    return null;
  }
  const student = parseStudentProfile(value.student);
  if (!student) return null;
  return {
    access_token: value.access_token,
    token_type: 'Bearer',
    expires_in: value.expires_in,
    student,
  };
}

function parseBiometricDevice(value: unknown): BiometricDevice | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !/^[1-9]\d*$/.test(value.id) ||
    (value.platform !== 'ANDROID' && value.platform !== 'IOS') ||
    typeof value.key_id !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.key_id) ||
    value.status !== 'ACTIVE'
  ) {
    return null;
  }
  return {
    id: value.id,
    platform: value.platform,
    key_id: value.key_id,
    status: 'ACTIVE',
  };
}

function parseQrSigningPublicKeys(value: unknown): QrSigningPublicKey[] | null {
  if (!isRecord(value) || !Array.isArray(value.keys) || value.keys.length > 9) {
    return null;
  }
  const keys: QrSigningPublicKey[] = [];
  const seenKids = new Set<string>();
  for (const candidate of value.keys) {
    if (
      !isRecord(candidate) ||
      Object.keys(candidate).some(
        key => !['kid', 'kty', 'crv', 'x', 'alg', 'use'].includes(key),
      ) ||
      typeof candidate.kid !== 'string' ||
      !/^[A-Za-z0-9._-]{1,64}$/.test(candidate.kid) ||
      seenKids.has(candidate.kid) ||
      candidate.kty !== 'OKP' ||
      candidate.crv !== 'Ed25519' ||
      typeof candidate.x !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(candidate.x) ||
      candidate.alg !== 'EdDSA' ||
      candidate.use !== 'sig'
    ) {
      return null;
    }
    seenKids.add(candidate.kid);
    keys.push({
      kid: candidate.kid,
      kty: 'OKP',
      crv: 'Ed25519',
      x: candidate.x,
      alg: 'EdDSA',
      use: 'sig',
    });
  }
  return keys;
}

const DECIMAL_ID = /^[1-9]\d{0,18}$/;

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isNullableBoolean(value: unknown): value is boolean | null {
  return value === null || typeof value === 'boolean';
}

function parseAttendanceChallenge(value: unknown): AttendanceChallenge | null {
  if (
    !isRecord(value) ||
    typeof value.challenge_id !== 'string' ||
    !DECIMAL_ID.test(value.challenge_id) ||
    typeof value.nonce !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(value.nonce) ||
    !isIsoTimestamp(value.expires_at)
  ) {
    return null;
  }
  return {
    challenge_id: value.challenge_id,
    nonce: value.nonce,
    expires_at: value.expires_at,
  };
}

function parseAttendanceRecord(value: unknown): AttendanceRecord | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !DECIMAL_ID.test(value.id) ||
    typeof value.session_id !== 'string' ||
    !DECIMAL_ID.test(value.session_id) ||
    (value.sync_mode !== 'ONLINE_REALTIME' &&
      value.sync_mode !== 'OFFLINE_CAMPUS_SYNC' &&
      value.sync_mode !== 'MANUAL_EXCEPTION') ||
    (value.status !== 'PRESENT' &&
      value.status !== 'REVIEW_REQUIRED' &&
      value.status !== 'REJECTED') ||
    typeof value.signature_verified !== 'boolean' ||
    !isNullableBoolean(value.gps_verified) ||
    !isNullableBoolean(value.wifi_verified) ||
    (value.scanned_at !== null && !isIsoTimestamp(value.scanned_at)) ||
    !isIsoTimestamp(value.recorded_at)
  ) {
    return null;
  }
  return {
    id: value.id,
    session_id: value.session_id,
    sync_mode: value.sync_mode,
    status: value.status,
    signature_verified: value.signature_verified,
    gps_verified: value.gps_verified,
    wifi_verified: value.wifi_verified,
    scanned_at: value.scanned_at as string | null,
    recorded_at: value.recorded_at,
  };
}

function parseAttendanceHistoryItem(
  value: unknown,
): AttendanceHistoryItem | null {
  const record = parseAttendanceRecord(value);
  if (
    !record ||
    !isRecord(value) ||
    typeof value.course_name !== 'string' ||
    typeof value.course_code !== 'string'
  ) {
    return null;
  }
  const optionalText = (field: unknown) =>
    typeof field === 'string' && field.length > 0 ? field : null;
  return {
    ...record,
    course_name: value.course_name,
    course_code: value.course_code,
    hall_name: optionalText(value.hall_name),
    wifi_network: optionalText(value.wifi_network),
  };
}

async function requestJson(
  path: string,
  init?: RequestInit,
  timeoutMs: number = API_TIMEOUT_MS,
): Promise<unknown> {
  const baseUrl = resolveApiBaseUrl(getApiOrigin());
  // ngrok can answer with an HTML warning page instead of proxying the request;
  // this header asks it to skip that page. Other hosts never receive it.
  const tunnelHeaders: Record<string, string> = isNgrokHostname(
    new URL(baseUrl).hostname,
  )
    ? { 'ngrok-skip-browser-warning': 'true' }
    : {};
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...tunnelHeaders,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    clearTimeout(timeout);
    if (controller.signal.aborted) {
      throw new ApiClientError(
        0,
        'REQUEST_TIMEOUT',
        'The server took too long to respond. Check your connection and try again.',
      );
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server. Check your connection and try again.',
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    clearTimeout(timeout);
    if (controller.signal.aborted) {
      throw new ApiClientError(
        0,
        'REQUEST_TIMEOUT',
        'The server took too long to respond. Check your connection and try again.',
      );
    }
    const contentType =
      response.headers.get('content-type')?.slice(0, 100) ??
      'missing content type';
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      `The server returned an unreadable response for ${path} (HTTP ${response.status}, ${contentType}). Try again later.`,
    );
  }
  clearTimeout(timeout);

  if (!response.ok) {
    const error = isRecord(body) && isRecord(body.error) ? body.error : null;
    throw new ApiClientError(
      response.status,
      error && typeof error.code === 'string' ? error.code : 'REQUEST_FAILED',
      error && typeof error.message === 'string'
        ? error.message
        : 'The request could not be completed. Try again.',
    );
  }

  return body;
}

export async function getApiHealth(): Promise<ApiHealth> {
  const body = await requestJson('/health');
  if (
    !isRecord(body) ||
    body.status !== 'ok' ||
    typeof body.service !== 'string'
  ) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The API health endpoint returned an unexpected response.',
    );
  }
  return { status: 'ok', service: body.service };
}

export async function getDepartments(): Promise<Department[]> {
  const body = await requestJson('/departments');
  if (!isRecord(body) || !Array.isArray(body.data)) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The department list returned an unexpected response.',
    );
  }
  const parsedDepartments = body.data.map(parseDepartment);
  if (parsedDepartments.some(department => department === null)) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The department list contains invalid data.',
    );
  }
  return parsedDepartments.filter(
    (department): department is Department => department !== null,
  );
}

export async function registerStudent(
  input: StudentRegistrationInput,
): Promise<StudentProfile> {
  const body = await requestJson('/auth/student/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (isRecord(body) && 'access_token' in body) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'Registration must complete before a sign-in session is issued.',
    );
  }
  const student = isRecord(body) ? parseStudentProfile(body.student) : null;
  if (!student) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The registration response did not contain a valid student account.',
    );
  }
  return student;
}

export async function loginStudent(
  identifier: string,
  password: string,
): Promise<StudentSession> {
  const body = await requestJson('/auth/student/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  const session = parseStudentSession(body);
  if (!session) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The sign-in response was incomplete. Try again later.',
    );
  }
  return session;
}

export async function createStudentBiometricLoginChallenge(
  matriculeNumber: string,
): Promise<StudentBiometricLoginChallenge> {
  const body = await requestJson('/auth/student/biometric/challenge', {
    method: 'POST',
    body: JSON.stringify({ matricule_number: matriculeNumber }),
  });
  const challenge = parseDeviceEnrollmentChallenge(body);
  if (!challenge) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The biometric sign-in challenge was invalid.',
    );
  }
  return challenge;
}

export async function loginStudentWithBiometrics(
  input: StudentBiometricLoginInput,
): Promise<StudentSession> {
  const body = await requestJson('/auth/student/biometric/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const session = parseStudentSession(body);
  if (!session) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The biometric sign-in response was incomplete. Try again later.',
    );
  }
  return session;
}

export async function getStudentProfile(
  accessToken: string,
): Promise<StudentProfile> {
  const body = await requestJson('/auth/student/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const student = isRecord(body) ? parseStudentProfile(body.student) : null;
  if (!student) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The profile response did not contain a valid student account.',
    );
  }
  return student;
}

export async function createDeviceEnrollmentChallenge(
  accessToken: string,
): Promise<DeviceEnrollmentChallenge> {
  const body = await requestJson('/biometric/devices/challenge', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const challenge = parseDeviceEnrollmentChallenge(body);
  if (!challenge) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The device enrollment challenge was invalid.',
    );
  }
  return challenge;
}

export async function getMyBiometricDevice(
  accessToken: string,
): Promise<BiometricDevice | null> {
  const body = await requestJson('/biometric/devices/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!isRecord(body) || !('device' in body)) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The active device response was invalid.',
    );
  }
  if (body.device === null) return null;
  const device = parseBiometricDevice(body.device);
  if (!device) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The active device response was invalid.',
    );
  }
  return device;
}

export async function registerBiometricDevice(
  accessToken: string,
  input: BiometricDeviceRegistrationInput,
): Promise<BiometricDevice> {
  const body = await requestJson('/biometric/devices', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(input),
  });
  const device = isRecord(body) ? parseBiometricDevice(body.device) : null;
  if (!device) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The device registration response was invalid.',
    );
  }
  return device;
}

export async function getQrSigningPublicKeys(): Promise<QrSigningPublicKey[]> {
  const body = await requestJson('/sessions/qr-signing-keys');
  const keys = parseQrSigningPublicKeys(body);
  if (!keys || keys.length === 0) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The QR verification key list was invalid.',
    );
  }
  return keys;
}

/**
 * Exchanges a scanned QR token for a single-use nonce (FR-13). The request is
 * aborted after {@link ATTENDANCE_CHALLENGE_TIMEOUT_MS}; a timeout surfaces as
 * `REQUEST_TIMEOUT` so the caller can report that online check-in is
 * unavailable instead of waiting.
 */
export async function createAttendanceChallenge(
  accessToken: string,
  qrToken: string,
): Promise<AttendanceChallenge> {
  const body = await requestJson(
    '/attendance/challenges',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ qr_token: qrToken }),
    },
    ATTENDANCE_CHALLENGE_TIMEOUT_MS,
  );
  const challenge = parseAttendanceChallenge(body);
  if (!challenge) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The attendance challenge was invalid.',
    );
  }
  return challenge;
}

/** Submits the biometric signature and scan-time presence evidence (FR-14). */
export async function verifyOnlineAttendance(
  accessToken: string,
  input: OnlineAttendanceVerificationInput,
): Promise<AttendanceRecord> {
  const body = await requestJson('/attendance/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      sync_mode: 'ONLINE_REALTIME',
      challenge_id: input.challenge_id,
      signature: input.signature,
      gps: input.gps,
      wifi: input.wifi,
    }),
  });
  const attendance = isRecord(body)
    ? parseAttendanceRecord(body.attendance)
    : null;
  if (!attendance) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The attendance result was invalid. Check your history before scanning again.',
    );
  }
  return attendance;
}

/** Loads the signed-in student's own attendance records, newest first (FR-21). */
export async function getAttendanceHistory(
  accessToken: string,
  page: { limit?: number; offset?: number } = {},
): Promise<AttendanceHistoryPage> {
  const limit = page.limit ?? 50;
  const offset = page.offset ?? 0;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(offset) ||
    offset < 0
  ) {
    throw new ApiClientError(
      0,
      'INVALID_PAGINATION',
      'Pagination parameters are invalid.',
    );
  }
  const body = await requestJson(
    `/attendance/history?limit=${limit}&offset=${offset}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    !isRecord(body.pagination) ||
    typeof body.pagination.has_more !== 'boolean'
  ) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The attendance history response was invalid.',
    );
  }
  const items = body.items.map(parseAttendanceHistoryItem);
  if (items.some(item => item === null)) {
    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      'The attendance history contains invalid data.',
    );
  }
  return {
    items: items.filter((item): item is AttendanceHistoryItem => item !== null),
    pagination: { limit, offset, has_more: body.pagination.has_more },
  };
}
