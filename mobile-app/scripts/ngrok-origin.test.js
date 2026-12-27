const { detectNgrokOrigin, isNgrokHostname } = require('./ngrok-origin');

const fetchMock = jest.spyOn(global, 'fetch');

function tunnels(list) {
  return { ok: true, json: async () => ({ tunnels: list }) };
}

beforeEach(() => fetchMock.mockReset());
afterAll(() => fetchMock.mockRestore());

describe('ngrok tunnel detection', () => {
  it('returns the HTTPS tunnel that forwards to the backend port', async () => {
    fetchMock.mockResolvedValue(
      tunnels([
        {
          public_url: 'https://other.ngrok-free.app',
          config: { addr: 'http://localhost:5173' },
        },
        {
          public_url: 'http://api-tunnel.ngrok-free.app',
          config: { addr: 'http://localhost:4000' },
        },
        {
          public_url: 'https://api-tunnel.ngrok-free.app',
          config: { addr: 'http://localhost:4000' },
        },
      ]),
    );

    await expect(
      detectNgrokOrigin({ apiUrl: 'http://127.0.0.1:4040' }),
    ).resolves.toBe('https://api-tunnel.ngrok-free.app');
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'http://127.0.0.1:4040/api/tunnels',
    );
  });

  it('accepts any ngrok domain and falls back to the first HTTPS tunnel', async () => {
    fetchMock.mockResolvedValue(
      tunnels([
        { public_url: 'https://team.ngrok.dev', config: { addr: '8080' } },
      ]),
    );
    await expect(detectNgrokOrigin()).resolves.toBe('https://team.ngrok.dev');
  });

  it('ignores non-ngrok public URLs', async () => {
    fetchMock.mockResolvedValue(
      tunnels([
        {
          public_url: 'https://ngrok-free.app.evil.test',
          config: { addr: '4000' },
        },
      ]),
    );
    await expect(detectNgrokOrigin()).resolves.toBeNull();
    expect(isNgrokHostname('ngrok-free.app.evil.test')).toBe(false);
  });

  it('returns null when ngrok is not running', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(detectNgrokOrigin()).resolves.toBeNull();
  });
});
