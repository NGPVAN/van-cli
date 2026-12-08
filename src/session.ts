import { refreshAccessToken, RefreshRejectedError } from './auth';
import { DEFAULT_LOGIN_URL } from './client';
import {
  accountKey,
  bearerTokenExpiry,
  updateAccount,
  type Account,
} from './credentials';
import {
  bearerForTenant,
  fetchVanToken,
  VanAccessDeniedError,
  VanAccessTokenRejectedError,
} from './vanToken';

// Rechecks access every 5 minutes, so a change an admin makes lands fast while the bearer keeps its 4-hour expiry.
export const ACCESS_RECHECK_MS = 5 * 60 * 1000;
// A denial is remembered for a minute so a turned-off user doesn't hit the login server on every command.
export const ACCESS_DENIAL_TTL_MS = 60 * 1000;
const ACCESS_TOKEN_EXPIRY_SKEW_MS = 60 * 1000;
const DEFAULT_TIMEOUT_MS = 15_000;
const REFRESH_SAVE_GRACE_MS = 15_000;

export type SessionBearer =
  | { status: 'ok'; bearerToken: string; stale: boolean }
  | { status: 'denied'; message: string }
  | { status: 'expired' }
  | { status: 'unavailable'; detail: string };

class SessionTimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SessionTimeoutError('timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

interface MintState {
  refreshing?: Promise<unknown>;
  abandoned?: boolean;
}

// Refreshes with the identity provider and saves the rotated refresh token before anything else can fail.
function refreshAndSave(account: Account, key: string, now: number, state: MintState): Promise<string> {
  const refreshing = (async () => {
    const refreshed = await refreshAccessToken(account.refreshToken);
    const patch: Partial<Account> = {
      refreshToken: refreshed.refreshToken,
      accessToken: refreshed.accessToken,
      accessTokenExpiry: new Date(now + refreshed.expiresIn * 1000).toISOString(),
    };
    await updateAccount(key, patch, account);
    Object.assign(account, patch);
    return refreshed.accessToken;
  })();
  state.refreshing = refreshing;
  return refreshing;
}

async function mintBearer(account: Account, key: string, now: number, state: MintState): Promise<string> {
  const expiry = account.accessTokenExpiry ? Date.parse(account.accessTokenExpiry) : NaN;
  const reusable = !!account.accessToken && now < expiry - ACCESS_TOKEN_EXPIRY_SKEW_MS;
  let accessToken = reusable ? account.accessToken! : await refreshAndSave(account, key, now, state);

  const mint = async () => bearerForTenant(
    await fetchVanToken(DEFAULT_LOGIN_URL, accessToken, { userId: account.userId, tenantUri: account.tenantUri }),
    account.userId,
    account.tenantUri
  );

  try {
    return await mint();
  } catch (err) {
    // A reused access token may have been revoked early; one fresh refresh settles it.
    if (!(err instanceof VanAccessTokenRejectedError) || !reusable || state.abandoned) throw err;
    accessToken = await refreshAndSave(account, key, now, state);
    return mint();
  }
}

// Returns the bearer to use for this command, asking the login server again once the last check is 5 minutes old.
export async function resolveSessionBearer(
  account: Account,
  options: { now?: number; timeoutMs?: number } = {}
): Promise<SessionBearer> {
  const now = options.now ?? Date.now();

  if (account.deniedUntil && now < Date.parse(account.deniedUntil)) {
    return { status: 'denied', message: account.deniedMessage ?? 'CLI access is turned off for you in this committee.' };
  }

  const hasBearer = !!account.vanBearerToken && now < Date.parse(account.vanBearerTokenExpiry);
  const checkedAt = account.vanBearerCheckedAt ? Date.parse(account.vanBearerCheckedAt) : NaN;
  if (hasBearer && now - checkedAt < ACCESS_RECHECK_MS) {
    return { status: 'ok', bearerToken: account.vanBearerToken, stale: false };
  }

  const key = accountKey(account);
  const state: MintState = {};
  try {
    const bearerToken = await withTimeout(mintBearer(account, key, now, state), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    await updateAccount(key, {
      vanBearerToken: bearerToken,
      vanBearerTokenExpiry: bearerTokenExpiry(),
      vanBearerCheckedAt: new Date(now).toISOString(),
      deniedUntil: undefined,
      deniedMessage: undefined,
    });
    return { status: 'ok', bearerToken, stale: false };
  } catch (err) {
    if (err instanceof VanAccessDeniedError) {
      // The bearer is dropped too, so a denial takes effect now rather than when the bearer expires.
      await updateAccount(key, {
        vanBearerToken: '',
        vanBearerTokenExpiry: new Date(0).toISOString(),
        vanBearerCheckedAt: undefined,
        deniedUntil: new Date(now + ACCESS_DENIAL_TTL_MS).toISOString(),
        deniedMessage: err.message,
      });
      return { status: 'denied', message: err.message };
    }
    // Lets an in-flight refresh finish saving its rotated token, for a bounded time, before falling back.
    if (err instanceof SessionTimeoutError) {
      state.abandoned = true;
      if (state.refreshing) {
        await withTimeout(state.refreshing, REFRESH_SAVE_GRACE_MS).catch(() => undefined);
      }
    }
    if (err instanceof RefreshRejectedError) {
      return { status: 'expired' };
    }
    // No decision was made, so an unexpired bearer is still used during an outage.
    if (hasBearer) {
      return { status: 'ok', bearerToken: account.vanBearerToken, stale: true };
    }
    const detail = err instanceof SessionTimeoutError ? 'timed out' : 'hit a network or server error';
    return { status: 'unavailable', detail };
  }
}
