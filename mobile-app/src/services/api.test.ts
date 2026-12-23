import {
  API_BASE_URL,
  createDeviceEnrollmentChallenge,
  getQrSigningPublicKeys,
  getDepartments,
  getStudentProfile,
  loginStudent,
  registerBiometricDevice,
  registerStudent,
  resolveApiBaseUrl,
  type StudentProfile,
} from './api';

const student: StudentProfile = {
  matricule_number: 'LMUI-26-0001',
  fullname: 'Student Example',
  email: 'student@example.edu',
  department_id: '4',
  department_name: 'Computer Science',
  level: 300,
};

const fetchMock = jest.spyOn(globalThis, 'fetch');

beforeEach(() => {
  fetchMock.mockReset();
});

afterAll(() => {
  fetchMock.mockRestore();
});

function response(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('student API client', () => {
  it('uses the configured HTTPS API origin without embedding a tunnel URL', () => {
    expect(API_BASE_URL).toBe('https://api.example.test/api');
    expect(resolveApiBaseUrl('https://sample.ngrok-free.app')).toBe(
      'https://sample.ngrok-free.app/api',
    );
  });

  it('rejects missing, malformed, or insecure public API origins', () => {
    for (const origin of [
      undefined,
      'not-a-url',
      'http://sample.ngrok-free.app',
      'https://sample.ngrok-free.app/api',
    ]) {
      try {
        resolveApiBaseUrl(origin);
        throw new Error('Expected invalid API origin to be rejected.');
      } catch (error) {
        expect(error).toMatchObject({ code: 'API_CONFIGURATION_ERROR' });
      }
    }
  });

  it('validates and returns the department list contract', async () => {
    fetchMock.mockResolvedValue(
      response(200, {
        data: [
          { dept_id: '1', dept_name: 'SOFTWARE ENGINEERING' },
          { dept_id: '4', dept_name: 'Computer Science' },
        ],
      }),
    );

    await expect(getDepartments()).resolves.toEqual([
      { dept_id: '1', dept_name: 'SOFTWARE ENGINEERING' },
      { dept_id: '4', dept_name: 'Computer Science' },
    ]);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/departments');
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty(
      'Authorization',
    );
  });

  it('rejects malformed department data instead of exposing an invalid choice', async () => {
    fetchMock.mockResolvedValue(
      response(200, { data: [{ dept_id: 0, dept_name: '' }] }),
    );

    await expect(getDepartments()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('posts registration without allowing the server response to contain a password', async () => {
    fetchMock.mockResolvedValue(response(201, { student }));

    await expect(
      registerStudent({
        fullname: student.fullname,
        email: student.email,
        password: 'a secure password',
        department_id: student.department_id,
        level: student.level,
      }),
    ).resolves.toEqual(student);

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/auth/student/register');
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toEqual({
      fullname: student.fullname,
      email: student.email,
      password: 'a secure password',
      department_id: student.department_id,
      level: student.level,
    });
  });

  it('rejects a registration response that issues a token before sign-in', async () => {
    fetchMock.mockResolvedValue(
      response(201, { access_token: 'unexpected-token', student }),
    );

    await expect(
      registerStudent({
        fullname: student.fullname,
        email: student.email,
        password: 'a secure password',
        department_id: student.department_id,
        level: student.level,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('returns a validated session and sends identifier login credentials in the request body', async () => {
    fetchMock.mockResolvedValue(
      response(200, {
        access_token: 'signed-token',
        token_type: 'Bearer',
        expires_in: 900,
        student,
      }),
    );

    await expect(
      loginStudent(student.matricule_number, 'a secure password'),
    ).resolves.toMatchObject({
      access_token: 'signed-token',
      token_type: 'Bearer',
      student,
    });

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/auth/student/login');
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toEqual({
      identifier: student.matricule_number,
      password: 'a secure password',
    });
  });

  it('rejects profile responses that contain a password hash', async () => {
    fetchMock.mockResolvedValue(
      response(200, { student: { ...student, password: 'not-for-clients' } }),
    );

    await expect(getStudentProfile('signed-token')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('sends the student bearer token to the protected profile endpoint', async () => {
    fetchMock.mockResolvedValue(response(200, { student }));

    await expect(getStudentProfile('signed-token')).resolves.toEqual(student);

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/auth/student/me');
    expect(options?.headers).toMatchObject({
      Authorization: 'Bearer signed-token',
    });
  });

  it('creates a validated device-enrollment challenge using the student token', async () => {
    fetchMock.mockResolvedValue(
      response(201, {
        challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        challenge: 'A'.repeat(43),
        expires_at: '2026-01-01T00:05:00.000Z',
      }),
    );

    await expect(createDeviceEnrollmentChallenge('student-token')).resolves.toEqual({
      challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
      challenge: 'A'.repeat(43),
      expires_at: '2026-01-01T00:05:00.000Z',
    });

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/biometric/devices/challenge');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toMatchObject({
      Authorization: 'Bearer student-token',
    });
  });

  it('rejects malformed or incorrectly sized enrollment challenges', async () => {
    fetchMock.mockResolvedValue(
      response(201, {
        challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        challenge: 'too-short',
        expires_at: 'not-a-date',
      }),
    );

    await expect(createDeviceEnrollmentChallenge('student-token')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('submits only public key and attestation data, and preserves fail-closed server errors', async () => {
    fetchMock.mockResolvedValue(
      response(503, {
        error: {
          code: 'DEVICE_ATTESTATION_UNAVAILABLE',
          message: 'Device enrollment is unavailable until platform attestation verification is configured.',
        },
      }),
    );

    await expect(
      registerBiometricDevice('student-token', {
        challenge_id: 'c3c6b96f-1969-4dfb-90cc-dedbe185ff56',
        challenge: 'A'.repeat(43),
        platform: 'ANDROID',
        key_id: 'a'.repeat(64),
        public_key_format: 'SPKI_DER_BASE64',
        public_key: 'QUJD',
        attestation_object: 'YWJj',
      }),
    ).rejects.toMatchObject({
      status: 503,
      code: 'DEVICE_ATTESTATION_UNAVAILABLE',
    });

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/biometric/devices');
    expect(options?.headers).toMatchObject({
      Authorization: 'Bearer student-token',
    });
    expect(JSON.parse(String(options?.body))).not.toHaveProperty('private_key');
  });

  it('accepts only public Ed25519 verification keys', async () => {
    fetchMock.mockResolvedValue(
      response(200, {
        keys: [
          {
            kid: 'qr-key-2026-01',
            kty: 'OKP',
            crv: 'Ed25519',
            x: 'A'.repeat(43),
            alg: 'EdDSA',
            use: 'sig',
          },
        ],
      }),
    );

    await expect(getQrSigningPublicKeys()).resolves.toEqual([
      {
        kid: 'qr-key-2026-01',
        kty: 'OKP',
        crv: 'Ed25519',
        x: 'A'.repeat(43),
        alg: 'EdDSA',
        use: 'sig',
      },
    ]);

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/sessions/qr-signing-keys');
    expect(options?.headers).not.toHaveProperty('Authorization');
  });

  it('rejects private or duplicate QR verification keys', async () => {
    const publicKey = {
      kid: 'qr-key-2026-01',
      kty: 'OKP',
      crv: 'Ed25519',
      x: 'A'.repeat(43),
      alg: 'EdDSA',
      use: 'sig',
    };
    fetchMock.mockResolvedValueOnce(
      response(200, {
        keys: [{ ...publicKey, d: 'private-key-material' }],
      }),
    );

    await expect(getQrSigningPublicKeys()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });

    fetchMock.mockResolvedValueOnce(
      response(200, { keys: [publicKey, publicKey] }),
    );
    await expect(getQrSigningPublicKeys()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('preserves safe API error codes and messages for form feedback', async () => {
    fetchMock.mockResolvedValue(
      response(401, {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Student identifier or password is incorrect.',
        },
      }),
    );

    await expect(loginStudent('unknown', 'incorrect')).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Student identifier or password is incorrect.',
    });
  });
});
