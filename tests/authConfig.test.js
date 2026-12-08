const { fetchAuthConfig, assertHttpsUrl } = require('../dist/authConfig');
const { fetchVanToken } = require('../dist/vanToken');

describe('HTTPS-only auth endpoints', () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('rejects a non-HTTPS URL', () => {
    expect(() => assertHttpsUrl('http://example.test', 'Login URL')).toThrow('Login URL must use HTTPS.');
    expect(() => assertHttpsUrl('not a url', 'Login URL')).toThrow('Login URL is not a valid URL.');
    expect(assertHttpsUrl('https://example.test/', 'Login URL')).toBe('https://example.test');
  });

  it('never contacts a non-HTTPS login server', async () => {
    await expect(fetchAuthConfig('http://login.example.test')).rejects.toThrow('must use HTTPS');
    await expect(fetchVanToken('http://login.example.test', 'access')).rejects.toThrow('must use HTTPS');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('refuses an identity provider domain that is not HTTPS', async () => {
    globalThis.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ domain: 'http://idp.example.test', clientId: 'c', audience: 'a' }),
    });

    await expect(fetchAuthConfig('https://login.example.test')).rejects.toThrow('Identity provider domain must use HTTPS.');
  });
});
