import request from 'supertest';
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../db/pool', () => ({
  pool: { query: vi.fn(), end: vi.fn() },
}));

import { createApp } from '../../../app';
import { pool } from '../../../db/pool';
import { createStaffAccessToken } from '../../identity/models/access-token';

const app = createApp();
const queryMock = vi.mocked(pool.query);
const lecturerToken = () =>
  createStaffAccessToken({ staff_id: '20', role: 'LECTURER' }).token;
const adminToken = () =>
  createStaffAccessToken({ staff_id: '10', role: 'ADMIN' }).token;

beforeEach(() => {
  queryMock.mockReset();
  vi.stubEnv('JWT_SECRET', 'sessions-test-secret-with-at-least-thirty-two-characters');
  vi.stubEnv('QR_SIGNING_KEY_ID', '');
  vi.stubEnv('QR_SIGNING_PRIVATE_KEY', '');
  vi.stubEnv('QR_SIGNING_PREVIOUS_PUBLIC_KEYS_JSON', '[]');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('session QR and closure APIs', () => {
  it('issues a token only for an open session owned by the lecturer', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '12', status: 'OPEN' }],
    } as never);

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({});

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('QR_SIGNING_UNAVAILABLE');
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(queryMock.mock.calls[0][1]).toEqual(['12', '20']);
  });

  it('returns a signed QR token when an Ed25519 key is configured', async () => {
    const keyPair = generateKeyPairSync('ed25519');
    vi.stubEnv('QR_SIGNING_KEY_ID', 'current-key');
    vi.stubEnv(
      'QR_SIGNING_PRIVATE_KEY',
      keyPair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    );
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '12', status: 'OPEN' }],
    } as never);

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.qr_token).toMatchObject({
      expires_in: 20,
      token_id: expect.any(String),
    });
    expect(response.body.qr_token.token.split('.')).toHaveLength(3);
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE KEY');
  });

  it('rejects a session owned by another lecturer without disclosing its existence', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] } as never);

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({});

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
    expect(response.body).not.toHaveProperty('session_id');
  });

  it('does not issue QR tokens for closed sessions', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '12', status: 'CLOSED' }],
    } as never);

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_NOT_OPEN');
  });

  it('closes an owned session and records the server close time in one statement', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: '12',
          status: 'CLOSED',
          closed_at: '2026-03-01T10:00:00.000Z',
        },
      ],
    } as never);

    const response = await request(app)
      .patch('/api/sessions/12/close')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.session).toEqual({
      id: '12',
      status: 'CLOSED',
      closed_at: '2026-03-01T10:00:00.000Z',
    });
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(String(queryMock.mock.calls[0][0])).toContain('SESSION_CLOSED');
    expect(queryMock.mock.calls[0][1]).toEqual(['12', '20']);
  });

  it('returns conflict for an already closed owned session', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ id: '12', status: 'CLOSED' }] } as never);

    const response = await request(app)
      .patch('/api/sessions/12/close')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_NOT_OPEN');
  });

  it('rejects non-lecturer callers before session database access', async () => {
    const response = await request(app)
      .patch('/api/sessions/12/close')
      .set('authorization', `Bearer ${adminToken()}`)
      .send({});

    expect(response.status).toBe(403);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('does not accept client-supplied QR signing material', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ id: '12', status: 'OPEN' }],
    } as never);

    const response = await request(app)
      .post('/api/sessions/12/qr-token')
      .set('authorization', `Bearer ${lecturerToken()}`)
      .send({ signing_secret: 'private-key-material' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REQUEST_BODY');
    expect(JSON.stringify(response.body)).not.toContain('private-key-material');
  });
});
