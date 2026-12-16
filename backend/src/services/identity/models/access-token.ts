import { createHmac, timingSafeEqual } from 'node:crypto';
import type { StaffRole } from './identity.model';

const TOKEN_LIFETIME_SECONDS = 15 * 60;
const TOKEN_ISSUER = 'powercode-attendance-api';
const TOKEN_AUDIENCE = 'powercode-api';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStaffRole(role: unknown): role is StaffRole {
  return (
    role === 'LECTURER' ||
    role === 'ADMIN' ||
    role === 'SUPER_ADMIN'
  );
}

interface TokenBase {
  sub: string;
  iss: typeof TOKEN_ISSUER;
  aud: typeof TOKEN_AUDIENCE;
  iat: number;
  exp: number;
}

export interface StaffAccessTokenClaims extends TokenBase {
  principalType: 'STAFF';
  staff_id: string;
  role: StaffRole;
}

export interface StudentAccessTokenClaims extends TokenBase {
  principalType: 'STUDENT';
  matricule_number: string;
  role?: 'STUDENT';
}

export type AccessTokenClaims =
  | StaffAccessTokenClaims
  | StudentAccessTokenClaims;

function getSigningSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes.');
  }
  return secret;
}

function encodeJson(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function sign(input: string): Buffer {
  return createHmac('sha256', getSigningSecret()).update(input).digest();
}

export function createStaffAccessToken(
  staff: { staff_id: string; role: StaffRole },
  now = Math.floor(Date.now() / 1000),
): { token: string; expiresIn: number } {
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson({
    sub: staff.staff_id,
    staff_id: staff.staff_id,
    principalType: 'STAFF',
    role: staff.role,
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    iat: now,
    exp: now + TOKEN_LIFETIME_SECONDS,
  });
  const signingInput = `${header}.${payload}`;
  const signature = sign(signingInput).toString('base64url');

  return {
    token: `${signingInput}.${signature}`,
    expiresIn: TOKEN_LIFETIME_SECONDS,
  };
}

export function createStudentAccessToken(
  matriculeNumber: string,
  now = Math.floor(Date.now() / 1000),
): { token: string; expiresIn: number } {
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson({
    sub: matriculeNumber,
    matricule_number: matriculeNumber,
    principalType: 'STUDENT',
    role: 'STUDENT',
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    iat: now,
    exp: now + TOKEN_LIFETIME_SECONDS,
  });
  const signingInput = `${header}.${payload}`;
  const signature = sign(signingInput).toString('base64url');

  return {
    token: `${signingInput}.${signature}`,
    expiresIn: TOKEN_LIFETIME_SECONDS,
  };
}

export function verifyAccessToken(
  token: string,
  now = Math.floor(Date.now() / 1000),
): AccessTokenClaims | null {
  if (token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(encodedSignature)) return null;

  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!isRecord(header) || header.alg !== 'HS256' || header.typ !== 'JWT' || !isRecord(payload)) {
    return null;
  }

  const expectedSignature = sign(`${encodedHeader}.${encodedPayload}`);
  const actualSignature = Buffer.from(encodedSignature, 'base64url');
  if (
    actualSignature.toString('base64url') !== encodedSignature ||
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  const claims = payload;
  if (
    claims.iss !== TOKEN_ISSUER ||
    claims.aud !== TOKEN_AUDIENCE ||
    typeof claims.sub !== 'string' ||
    typeof claims.iat !== 'number' ||
    typeof claims.exp !== 'number' ||
    !Number.isInteger(claims.iat) ||
    !Number.isInteger(claims.exp) ||
    claims.iat > now + 60 ||
    claims.exp <= now ||
    claims.exp <= claims.iat ||
    claims.exp - claims.iat > TOKEN_LIFETIME_SECONDS
  ) {
    return null;
  }

  if (
    claims.principalType === 'STAFF' &&
    typeof claims.staff_id === 'string' &&
    claims.staff_id === claims.sub &&
    isStaffRole(claims.role)
  ) {
    return {
      sub: claims.sub,
      staff_id: claims.staff_id,
      principalType: 'STAFF',
      role: claims.role,
      iss: TOKEN_ISSUER,
      aud: TOKEN_AUDIENCE,
      iat: claims.iat,
      exp: claims.exp,
    };
  }

  if (
    claims.principalType === 'STUDENT' &&
    typeof claims.matricule_number === 'string' &&
    claims.matricule_number === claims.sub &&
    (claims.role === undefined || claims.role === 'STUDENT')
  ) {
    return {
      sub: claims.sub,
      matricule_number: claims.matricule_number,
      principalType: 'STUDENT',
      ...(claims.role === 'STUDENT' ? { role: 'STUDENT' as const } : {}),
      iss: TOKEN_ISSUER,
      aud: TOKEN_AUDIENCE,
      iat: claims.iat,
      exp: claims.exp,
    };
  }

  return null;
}
