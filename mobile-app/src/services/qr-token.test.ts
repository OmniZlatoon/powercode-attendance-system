import { decodeBase64UrlAscii, parseAttendanceQr } from './qr-token';
import {
  base64UrlFromAscii,
  base64UrlFromBytes,
} from '../config/test-base64url';

function encode(value: unknown): string {
  return base64UrlFromAscii(JSON.stringify(value));
}

const header = { alg: 'EdDSA', typ: 'JWT', kid: 'qr-2026-12' };
const payload = {
  iss: 'powercode-attendance-api',
  aud: 'powercode-attendance',
  sub: '44',
  jti: '3f2b8c1e-5d4a-4b6f-9e8d-7c6b5a4f3e2d',
  iat: 1_790_000_000,
  exp: 1_790_000_020,
};
const signature = base64UrlFromBytes(new Array(64).fill(7));

function token(h: unknown = header, p: unknown = payload): string {
  return `${encode(h)}.${encode(p)}.${signature}`;
}

describe('attendance QR parsing', () => {
  it('extracts the token id and session id from a well-formed code', () => {
    expect(parseAttendanceQr(`  ${token()}\n`)).toEqual({
      token: token(),
      tokenId: payload.jti,
      sessionId: '44',
    });
  });

  it('does not judge expiry with the phone clock', () => {
    expect(
      parseAttendanceQr(token(header, { ...payload, exp: 1 })),
    ).not.toBeNull();
  });

  it.each([
    ['a URL', 'https://example.test/attendance'],
    ['two segments', `${encode(header)}.${encode(payload)}`],
    ['padding', `${token()}=`],
    ['a non-string', 42],
    ['an oversized value', `${token()}${'A'.repeat(2100)}`],
    ['the wrong algorithm', token({ ...header, alg: 'HS256' })],
    ['no key id', token({ alg: 'EdDSA', typ: 'JWT' })],
    ['another issuer', token(header, { ...payload, iss: 'someone-else' })],
    ['another audience', token(header, { ...payload, aud: 'other' })],
    ['a non-decimal session', token(header, { ...payload, sub: 'abc' })],
    ['a non-UUID token id', token(header, { ...payload, jti: 'abc' })],
    ['a missing expiry', token(header, { ...payload, exp: undefined })],
    ['a JSON array payload', `${encode(header)}.${encode([1])}.${signature}`],
  ])('rejects %s', (_label, value) => {
    expect(parseAttendanceQr(value)).toBeNull();
  });

  it('decodes only canonical ASCII base64url', () => {
    expect(decodeBase64UrlAscii(base64UrlFromAscii('{"a":1}'))).toBe('{"a":1}');
    expect(decodeBase64UrlAscii('QQ')).toBe('A');
    expect(decodeBase64UrlAscii('QR')).toBeNull();
    expect(decodeBase64UrlAscii('A')).toBeNull();
    expect(decodeBase64UrlAscii(base64UrlFromBytes([0xff]))).toBeNull();
  });
});
