import {
  ATTENDANCE_CHALLENGE_TIMEOUT_MS,
  ApiClientError,
  createAttendanceChallenge,
  getAttendanceHistory,
  verifyOnlineAttendance,
} from './api';

const fetchMock = jest.spyOn(globalThis, 'fetch');

function response(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: { get: () => 'application/json' },
  } as unknown as Response;
}

const record = {
  id: '9',
  session_id: '44',
  sync_mode: 'ONLINE_REALTIME',
  status: 'PRESENT',
  signature_verified: true,
  gps_verified: true,
  wifi_verified: null,
  scanned_at: '2026-12-01T08:00:00.000Z',
  recorded_at: '2026-12-01T08:00:01.000Z',
};

beforeEach(() => {
  fetchMock.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

afterAll(() => {
  fetchMock.mockRestore();
});

describe('attendance API client', () => {
  it('posts the scanned QR token with the student bearer token', async () => {
    fetchMock.mockResolvedValueOnce(
      response(201, {
        challenge_id: '501',
        nonce: 'A'.repeat(43),
        expires_at: '2026-12-01T08:00:45.000Z',
      }),
    );

    await expect(
      createAttendanceChallenge('student-token', 'a.b.c'),
    ).resolves.toEqual({
      challenge_id: '501',
      nonce: 'A'.repeat(43),
      expires_at: '2026-12-01T08:00:45.000Z',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.test/api/attendance/challenges');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer student-token',
    });
    expect(JSON.parse(String(init?.body))).toEqual({ qr_token: 'a.b.c' });
  });

  it('aborts the challenge request after 3 seconds', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );

    const caught = createAttendanceChallenge('student-token', 'a.b.c').catch(
      (error: unknown) => error,
    );
    jest.advanceTimersByTime(ATTENDANCE_CHALLENGE_TIMEOUT_MS - 1);
    await Promise.resolve();
    const signal = fetchMock.mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(await caught).toMatchObject({ code: 'REQUEST_TIMEOUT' });
    expect(ATTENDANCE_CHALLENGE_TIMEOUT_MS).toBe(3000);
  });

  it.each([
    [
      {
        challenge_id: '501',
        nonce: 'short',
        expires_at: '2026-12-01T08:00:45.000Z',
      },
    ],
    [
      {
        challenge_id: '0',
        nonce: 'A'.repeat(43),
        expires_at: '2026-12-01T08:00:45.000Z',
      },
    ],
    [{ challenge_id: '501', nonce: 'A'.repeat(43), expires_at: 'soon' }],
    [null],
  ])('rejects a malformed challenge %#', async body => {
    fetchMock.mockResolvedValueOnce(response(201, body));
    await expect(createAttendanceChallenge('t', 'a.b.c')).rejects.toMatchObject(
      {
        code: 'INVALID_RESPONSE',
      },
    );
  });

  it('preserves server error codes for the check-in flow', async () => {
    fetchMock.mockResolvedValueOnce(
      response(409, {
        error: {
          code: 'QR_TOKEN_EXPIRED',
          message: 'This QR code has expired.',
        },
      }),
    );
    const error = await createAttendanceChallenge('t', 'a.b.c').catch(e => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status: 409, code: 'QR_TOKEN_EXPIRED' });
  });

  it('submits exactly the online verification contract', async () => {
    fetchMock.mockResolvedValueOnce(response(201, { attendance: record }));

    const result = await verifyOnlineAttendance('student-token', {
      challenge_id: '501',
      signature: 'MEUCIQ==',
      gps: { latitude: 4.1, longitude: 9.2, accuracyM: 6 },
      wifi: { connected: true, ssid: 'Campus', bssid: null },
    });

    expect(result).toEqual(record);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.test/api/attendance/verify');
    expect(JSON.parse(String(init?.body))).toEqual({
      sync_mode: 'ONLINE_REALTIME',
      challenge_id: '501',
      signature: 'MEUCIQ==',
      gps: { latitude: 4.1, longitude: 9.2, accuracyM: 6 },
      wifi: { connected: true, ssid: 'Campus', bssid: null },
    });
  });

  it('sends null evidence explicitly instead of omitting it', async () => {
    fetchMock.mockResolvedValueOnce(response(201, { attendance: record }));
    await verifyOnlineAttendance('t', {
      challenge_id: '501',
      signature: 'MEUCIQ==',
      gps: null,
      wifi: null,
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toHaveProperty('gps', null);
    expect(body).toHaveProperty('wifi', null);
  });

  it('rejects a verification result with an unknown status', async () => {
    fetchMock.mockResolvedValueOnce(
      response(201, { attendance: { ...record, status: 'MAYBE' } }),
    );
    await expect(
      verifyOnlineAttendance('t', {
        challenge_id: '501',
        signature: 'MEUCIQ==',
        gps: null,
        wifi: null,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('loads the caller-scoped history page', async () => {
    fetchMock.mockResolvedValueOnce(
      response(200, {
        items: [
          {
            ...record,
            course_name: 'Software Construction',
            course_code: 'SWE301',
          },
        ],
        pagination: { limit: 20, offset: 0, has_more: false },
      }),
    );

    const page = await getAttendanceHistory('student-token', { limit: 20 });

    expect(page.items[0]).toMatchObject({ id: '9', course_code: 'SWE301' });
    expect(page.pagination).toEqual({ limit: 20, offset: 0, has_more: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://api.example.test/api/attendance/history?limit=20&offset=0',
    );
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer student-token',
    });
  });

  it('rejects history that contains an invalid record', async () => {
    fetchMock.mockResolvedValueOnce(
      response(200, {
        items: [{ ...record, course_name: 'X' }],
        pagination: { limit: 50, offset: 0, has_more: false },
      }),
    );
    await expect(getAttendanceHistory('t')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('refuses invalid pagination without calling the server', async () => {
    await expect(
      getAttendanceHistory('t', { limit: 500 }),
    ).rejects.toMatchObject({
      code: 'INVALID_PAGINATION',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
