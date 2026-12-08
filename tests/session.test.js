jest.mock('../dist/auth', () => {
  const actual = jest.requireActual('../dist/auth');
  return { ...actual, refreshAccessToken: jest.fn() };
});
jest.mock('../dist/credentials', () => {
  const actual = jest.requireActual('../dist/credentials');
  return { ...actual, updateAccount: jest.fn().mockResolvedValue(undefined) };
});

const { refreshAccessToken, RefreshRejectedError } = require('../dist/auth');
const { updateAccount } = require('../dist/credentials');
const { resolveSessionBearer, ACCESS_RECHECK_MS } = require('../dist/session');

const NOW = Date.parse('2026-12-07T12:00:00Z');
const TENANT = 'ngpvan://van/XX/XX/1/123';
const iso = (ms) => new Date(ms).toISOString();

function account(overrides = {}) {
  return {
    refreshToken: 'refresh-1',
    vanBearerToken: 'bearer-old',
    vanBearerTokenExpiry: iso(NOW + 60 * 60 * 1000),
    vanBearerCheckedAt: iso(NOW - ACCESS_RECHECK_MS - 1),
    accessToken: 'access-1',
    accessTokenExpiry: iso(NOW + 30 * 60 * 1000),
    userId: 7,
    userName: 'alex',
    tenantUri: TENANT,
    committeeName: 'Test Committee',
    ...overrides,
  };
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

const granted = (bearerToken = 'bearer-new', tenantUri = TENANT, userId = 7) => response(200, {
  users: [{ userId, userName: 'alex', tenants: [{ committeeName: 'Test Committee', stateId: 'XX', tenantUri }] }],
  bearerToken,
});

describe('resolveSessionBearer', () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn();
    refreshAccessToken.mockReset();
    updateAccount.mockClear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('reuses a bearer checked in the last 5 minutes without asking VAN', async () => {
    const result = await resolveSessionBearer(account({ vanBearerCheckedAt: iso(NOW - 1000) }), { now: NOW });

    expect(result).toEqual({ status: 'ok', bearerToken: 'bearer-old', stale: false });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('rechecks with the stored access token once the last check is 5 minutes old', async () => {
    globalThis.fetch.mockResolvedValueOnce(granted());

    const result = await resolveSessionBearer(account(), { now: NOW });

    expect(result).toEqual({ status: 'ok', bearerToken: 'bearer-new', stale: false });
    expect(refreshAccessToken).not.toHaveBeenCalled();
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('https://api.securevan.com/vanCli/api/v1/token');
    expect(init.headers.Authorization).toBe('Bearer access-1');
    expect(JSON.parse(init.body)).toEqual({ userId: 7, tenantUri: TENANT });
    expect(updateAccount).toHaveBeenLastCalledWith('alex/Test Committee', expect.objectContaining({
      vanBearerToken: 'bearer-new',
      vanBearerCheckedAt: iso(NOW),
      deniedUntil: undefined,
    }));
  });

  it('saves the rotated refresh token even when the VAN mint then fails', async () => {
    refreshAccessToken.mockResolvedValueOnce({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresIn: 3600 });
    globalThis.fetch.mockResolvedValueOnce(response(503, {}));

    const result = await resolveSessionBearer(account({ accessTokenExpiry: iso(NOW - 1) }), { now: NOW });

    expect(updateAccount).toHaveBeenCalledWith('alex/Test Committee', {
      refreshToken: 'refresh-2',
      accessToken: 'access-2',
      accessTokenExpiry: iso(NOW + 3600 * 1000),
    }, expect.anything());
    expect(result).toEqual({ status: 'ok', bearerToken: 'bearer-old', stale: true });
  });

  it('does not start a retry refresh after the check has timed out', async () => {
    let finishMint;
    globalThis.fetch.mockReturnValueOnce(new Promise((resolve) => { finishMint = resolve; }));

    const result = await resolveSessionBearer(account(), { now: NOW, timeoutMs: 10 });
    finishMint(response(401, {}));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(result).toEqual({ status: 'ok', bearerToken: 'bearer-old', stale: true });
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('waits for a slow refresh to save its rotated token before giving up', async () => {
    let finishRefresh;
    refreshAccessToken.mockReturnValueOnce(new Promise((resolve) => { finishRefresh = resolve; }));

    const pending = resolveSessionBearer(account({ accessTokenExpiry: iso(NOW - 1) }), { now: NOW, timeoutMs: 10 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(updateAccount).not.toHaveBeenCalled();
    finishRefresh({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresIn: 3600 });

    await expect(pending).resolves.toEqual({ status: 'ok', bearerToken: 'bearer-old', stale: true });
    expect(updateAccount).toHaveBeenCalledWith('alex/Test Committee', expect.objectContaining({ refreshToken: 'refresh-2' }), expect.anything());
  });

  it('stops at once with the admin message when CLI access is turned off', async () => {
    globalThis.fetch.mockResolvedValueOnce(response(403, {
      errors: [{ code: 'EXAMPLE_DENIAL_CODE', text: 'CLI access is turned off for Test Committee.' }],
    }));

    const result = await resolveSessionBearer(account(), { now: NOW });

    expect(result).toEqual({ status: 'denied', message: 'CLI access is turned off for Test Committee.' });
    expect(updateAccount).toHaveBeenLastCalledWith('alex/Test Committee', expect.objectContaining({
      vanBearerToken: '',
      deniedUntil: iso(NOW + 60 * 1000),
      deniedMessage: 'CLI access is turned off for Test Committee.',
    }));
  });

  it('reports lost committee access as a denial, not a mismatch', async () => {
    globalThis.fetch.mockResolvedValueOnce(response(200, { users: [{ userId: 7, userName: 'alex', tenants: [] }] }));

    const result = await resolveSessionBearer(account(), { now: NOW });

    expect(result.status).toBe('denied');
    expect(result.message).toContain('did not issue a token for this committee');
  });

  it('remembers a denial for a minute without asking VAN again', async () => {
    const result = await resolveSessionBearer(
      account({ deniedUntil: iso(NOW + 30 * 1000), deniedMessage: 'Blocked.' }),
      { now: NOW }
    );

    expect(result).toEqual({ status: 'denied', message: 'Blocked.' });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('refuses a bearer issued for a different committee', async () => {
    globalThis.fetch.mockResolvedValueOnce(granted('bearer-other', 'ngpvan://van/XX/XX/1/999'));

    const result = await resolveSessionBearer(account(), { now: NOW });

    expect(result.status).toBe('denied');
    expect(updateAccount).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ vanBearerToken: 'bearer-other' }));
  });

  it('refreshes once when VAN rejects a reused access token', async () => {
    refreshAccessToken.mockResolvedValueOnce({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresIn: 3600 });
    globalThis.fetch.mockResolvedValueOnce(response(401, {})).mockResolvedValueOnce(granted());

    const result = await resolveSessionBearer(account(), { now: NOW });

    expect(result).toEqual({ status: 'ok', bearerToken: 'bearer-new', stale: false });
    expect(globalThis.fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer access-2');
  });

  it('asks for a new login when the refresh token is rejected', async () => {
    refreshAccessToken.mockRejectedValueOnce(new RefreshRejectedError('Token refresh failed (403)'));

    const result = await resolveSessionBearer(account({ accessToken: undefined }), { now: NOW });

    expect(result).toEqual({ status: 'expired' });
  });

  it('reports VAN as unavailable when there is no unexpired bearer to fall back on', async () => {
    globalThis.fetch.mockRejectedValueOnce(new Error('ECONNRESET'));

    const result = await resolveSessionBearer(account({ vanBearerTokenExpiry: iso(NOW - 1) }), { now: NOW });

    expect(result).toEqual({ status: 'unavailable', detail: 'hit a network or server error' });
  });
});
