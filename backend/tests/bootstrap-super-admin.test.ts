import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));
vi.mock('../src/db/migrate', () => ({
  runMigrations: vi.fn(),
}));

import { pool } from '../src/db/pool';
import { runMigrations } from '../src/db/migrate';
import { bootstrapInitialSuperAdmin } from '../src/services/identity/bootstrap-super-admin';
import { verifyPassword } from '../src/services/identity/models/password';

const queryMock = vi.mocked(pool.query);
const migrateMock = vi.mocked(runMigrations);
const bootstrapPassword = 'temporary bootstrap password';

function queueRows(rows: unknown[]): void {
  queryMock.mockResolvedValueOnce({ rows } as never);
}

beforeEach(() => {
  vi.stubEnv('SUPER_ADMIN_EMAIL', 'Root.Admin@Example.edu');
  vi.stubEnv('SUPER_ADMIN_PASSWORD', bootstrapPassword);
  queryMock.mockReset();
  migrateMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('initial SUPER_ADMIN bootstrap', () => {
  it('creates a hashed initial account and audit event through one atomic query', async () => {
    queueRows([{ staff_id: '1' }]);

    await bootstrapInitialSuperAdmin();

    expect(migrateMock).toHaveBeenCalledOnce();
    expect(queryMock).toHaveBeenCalledOnce();
    expect(queryMock.mock.calls[0][0]).toContain('WHERE NOT EXISTS (SELECT 1 FROM identity.staff)');
    expect(queryMock.mock.calls[0][0]).toContain('audit.security_audit_logs');
    const queryValues = queryMock.mock.calls[0][1] as unknown[];
    expect(queryValues[0]).toBe('root.admin@example.edu');
    expect(queryValues[1]).toBe('Initial Super Administrator');
    expect(queryValues[2]).not.toBe(bootstrapPassword);
    expect(await verifyPassword(bootstrapPassword, String(queryValues[2]))).toBe(true);
  });

  it('refuses to create or alter an account after any staff account exists', async () => {
    queueRows([]);
    queueRows([{ staff_count: 2 }]);

    await expect(bootstrapInitialSuperAdmin()).rejects.toThrow(
      'Bootstrap is only allowed before the first staff account exists',
    );

    expect(migrateMock).toHaveBeenCalledOnce();
    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it('requires both bootstrap credentials before running migrations', async () => {
    vi.stubEnv('SUPER_ADMIN_PASSWORD', '');

    await expect(bootstrapInitialSuperAdmin()).rejects.toThrow(
      'Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD',
    );

    expect(migrateMock).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });
});
