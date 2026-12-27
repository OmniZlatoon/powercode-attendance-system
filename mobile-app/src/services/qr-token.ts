/**
 * Client-side shape check for a projected attendance QR code.
 *
 * The phone does not verify the EdDSA signature or judge expiry: the server
 * does both against its own clock (FR-13). This parser only rejects codes that
 * cannot be attendance tokens, so a stray QR code never reaches the API, and
 * extracts the token id and session id used to dedupe repeated scans and to
 * reconcile a lost verification response. Nothing decoded here is trusted.
 */

export type ScannedAttendanceQr = {
  /** The compact JWT exactly as scanned; sent to the server unchanged. */
  token: string;
  /** `jti`: unique per projected code. */
  tokenId: string;
  /** `sub`: the attendance session the code claims to belong to. */
  sessionId: string;
};

const MAX_QR_TOKEN_LENGTH = 2048;
const SEGMENT = /^[A-Za-z0-9_-]+$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DECIMAL_ID = /^[1-9]\d{0,18}$/;
/* eslint-disable no-bitwise -- base64 is defined in terms of bit groups */
const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Decodes unpadded base64url to an ASCII string, or null if not canonical. */
export function decodeBase64UrlAscii(segment: string): string | null {
  if (!SEGMENT.test(segment) || segment.length % 4 === 1) return null;
  let bits = 0;
  let bitCount = 0;
  let output = '';
  for (const character of segment) {
    bits = (bits << 6) | ALPHABET.indexOf(character);
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      const byte = (bits >> bitCount) & 0xff;
      if (byte > 0x7e || (byte < 0x20 && byte !== 0x09)) return null;
      output += String.fromCharCode(byte);
    }
  }
  // Leftover bits must be zero for a canonical encoding.
  if ((bits & ((1 << bitCount) - 1)) !== 0) return null;
  return output;
}

function parseJsonObject(segment: string): Record<string, unknown> | null {
  const text = decodeBase64UrlAscii(segment);
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function parseAttendanceQr(raw: unknown): ScannedAttendanceQr | null {
  if (typeof raw !== 'string') return null;
  const token = raw.trim();
  if (!token || token.length > MAX_QR_TOKEN_LENGTH) return null;
  const segments = token.split('.');
  if (segments.length !== 3 || !segments.every(part => SEGMENT.test(part))) {
    return null;
  }
  const header = parseJsonObject(segments[0]);
  const payload = parseJsonObject(segments[1]);
  if (
    !header ||
    header.alg !== 'EdDSA' ||
    header.typ !== 'JWT' ||
    typeof header.kid !== 'string' ||
    !header.kid ||
    !payload ||
    payload.iss !== 'powercode-attendance-api' ||
    payload.aud !== 'powercode-attendance' ||
    typeof payload.sub !== 'string' ||
    !DECIMAL_ID.test(payload.sub) ||
    typeof payload.jti !== 'string' ||
    !UUID.test(payload.jti) ||
    !Number.isSafeInteger(payload.iat) ||
    !Number.isSafeInteger(payload.exp)
  ) {
    return null;
  }
  return { token, tokenId: payload.jti.toLowerCase(), sessionId: payload.sub };
}
