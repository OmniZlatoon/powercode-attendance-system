import { vi } from 'vitest';

vi.mock('../../../backend/src/db/pool', () => ({
  pool: {
    query: vi.fn(),
    connect: vi.fn(),
    end: vi.fn(),
  },
}));

import { createApp } from '../../../backend/src/app';
import { pool } from '../../../backend/src/db/pool';
import {
  createStaffAccessToken,
  createStudentAccessToken,
} from '../../../backend/src/services/identity/models/access-token';

export const app = createApp();
export const queryMock = vi.mocked(pool.query);
export const connectMock = vi.mocked(pool.connect);

export function staffToken(
  role: 'LECTURER' | 'ADMIN' | 'SUPER_ADMIN',
  staffId = '20',
  now?: number,
): string {
  return createStaffAccessToken({ staff_id: staffId, role }, now).token;
}

export function studentToken(matriculeNumber = 'LMUI-26-0001'): string {
  return createStudentAccessToken(matriculeNumber).token;
}

export function queueQueryRows(...rows: readonly (readonly unknown[])[]): void {
  for (const resultRows of rows) {
    queryMock.mockResolvedValueOnce({ rows: [...resultRows] } as never);
  }
}

export function hasQueryContaining(fragment: string): boolean {
  for (const call of queryMock.mock.calls) {
    if (String(call[0]).includes(fragment)) return true;
  }
  return false;
}

export function hasQueryContainingValue(fragment: string, value: string): boolean {
  for (const call of queryMock.mock.calls) {
    const parameters: unknown = call[1];
    if (String(call[0]).includes(fragment)
      && Array.isArray(parameters)
      && parameters.includes(value)) {
      return true;
    }
  }
  return false;
}

export function resetDatabaseMocks(): void {
  queryMock.mockReset();
  connectMock.mockReset();
}

export function decodeTokenPayload(token: string): Record<string, unknown> | null {
  const payload = token.split('.')[1];
  if (!payload) return null;

  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}
