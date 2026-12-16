import {
  API_BASE_URL,
  getDepartments,
  getStudentProfile,
  loginStudent,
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
