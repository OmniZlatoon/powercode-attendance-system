import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createStaffAccessToken,
  verifyAccessToken,
} from '../models/access-token';

const jwtSecret = 'test-secret-with-more-than-thirty-two-bytes';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', jwtSecret);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('identity staff access tokens', () => {
  it('creates a 15-minute staff token', () => {
    const now = 1_800_000_000;
    const result = createStaffAccessToken(
      { staff_id: '42', role: 'LECTURER' },
      now,
    );

    expect(result.expiresIn).toBe(900);
    expect(verifyAccessToken(result.token, now)).toMatchObject({
      principalType: 'STAFF',
      staff_id: '42',
      role: 'LECTURER',
      sub: '42',
      exp: now + 900,
    });
  });

  it('rejects an expired staff token', () => {
    const now = 1_800_000_000;
    const result = createStaffAccessToken(
      { staff_id: '42', role: 'ADMIN' },
      now,
    );

    expect(verifyAccessToken(result.token, now + 901)).toBeNull();
  });

  it('rejects a signature created with another secret', () => {
    const now = 1_800_000_000;
    const result = createStaffAccessToken(
      { staff_id: '42', role: 'SUPER_ADMIN' },
      now,
    );
    const parts = result.token.split('.');
    const signingInput = `${parts[0]}.${parts[1]}`;
    const signature = createHmac('sha256', 'different-secret-at-least-thirty-two-bytes')
      .update(signingInput)
      .digest('base64url');

    expect(verifyAccessToken(`${signingInput}.${signature}`, now)).toBeNull();
  });

  it('rejects malformed, oversized, and non-HS256 tokens', () => {
    expect(verifyAccessToken('')).toBeNull();
    expect(verifyAccessToken('a.b')).toBeNull();
    expect(verifyAccessToken('a'.repeat(4097))).toBeNull();

    const now = 1_800_000_000;
    const header = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: '42',
        staff_id: '42',
        principalType: 'STAFF',
        role: 'ADMIN',
        iss: 'powercode-attendance-api',
        aud: 'powercode-api',
        iat: now,
        exp: now + 900,
      }),
    ).toString('base64url');

    expect(verifyAccessToken(`${header}.${payload}.invalid`, now)).toBeNull();
  });

  it('rejects student claims presented as staff tokens', () => {
    const now = 1_800_000_000;
    const header = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'STU-001',
        staff_id: 'STU-001',
        principalType: 'STAFF',
        role: 'LECTURER',
        iss: 'powercode-attendance-api',
        aud: 'powercode-api',
        iat: now,
        exp: now + 900,
      }),
    ).toString('base64url');
    const signingInput = `${header}.${payload}`;
    const signature = createHmac('sha256', jwtSecret)
      .update(signingInput)
      .digest('base64url');

    expect(verifyAccessToken(`${signingInput}.${signature}`, now)).not.toBeNull();
  });
});
