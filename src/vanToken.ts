import { assertHttpsUrl } from './authConfig';

export interface VanTenant {
  committeeName: string;
  stateId: string;
  tenantUri: string;
}

export interface VanUser {
  userId: number;
  userName: string;
  tenants: VanTenant[];
}

export interface VanTokenResponse {
  users: VanUser[];
  bearerToken?: string;
}

export interface VanTokenFilter {
  userId?: number;
  tenantUri?: string;
}

// The login server refused a bearer for this user and committee, with its reason code and message.
export class VanAccessDeniedError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'VanAccessDeniedError';
  }
}

// The login server rejected the identity provider access token itself, so a fresh one may succeed.
export class VanAccessTokenRejectedError extends Error {}

const GENERIC_DENIAL = 'VAN did not issue a token for this committee. Ask your admin for access, or run "van auth login".';

async function readDenial(res: Response): Promise<VanAccessDeniedError> {
  const body = (await res.json().catch(() => null)) as { errors?: Array<{ code?: string; text?: string }> } | null;
  const error = body?.errors?.[0];
  return new VanAccessDeniedError(error?.code ?? 'ACCESS_DENIED', error?.text ?? GENERIC_DENIAL);
}

// Mints a VAN bearer token from an identity provider access token. This requires VAN's
// user/tenant database, so unlike the rest of the auth flow it can't be done client-side.
export async function fetchVanToken(
  loginUrl: string,
  accessToken: string,
  filter: VanTokenFilter = {}
): Promise<VanTokenResponse> {
  const base = assertHttpsUrl(loginUrl, 'Login URL');
  let res: Response;
  try {
    res = await fetch(`${base}/vanCli/api/v1/token`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(filter),
    });
  } catch (err: any) {
    throw new Error(`Failed to reach login server: ${err.cause?.message ?? err.message}`);
  }

  if (res.status === 403) {
    throw await readDenial(res);
  }
  if (res.status === 401) {
    throw new VanAccessTokenRejectedError('Login server rejected the access token.');
  }
  if (!res.ok) {
    throw new Error(`Login server error (${res.status})`);
  }

  return res.json() as Promise<VanTokenResponse>;
}

// Returns the bearer only when the response is for exactly the user and committee asked for.
export function bearerForTenant(data: VanTokenResponse, userId: number, tenantUri: string): string {
  const returned = (data.users ?? []).flatMap(u => (u.tenants ?? []).map(t => ({ userId: u.userId, tenantUri: t.tenantUri })));
  if (returned.length === 0 || !data.bearerToken) {
    throw new VanAccessDeniedError('ACCESS_DENIED', GENERIC_DENIAL);
  }
  const matches = returned.length === 1
    && returned[0].userId === userId
    && returned[0].tenantUri.toLowerCase() === tenantUri.toLowerCase();
  if (!matches) {
    throw new VanAccessDeniedError('TENANT_MISMATCH', 'VAN returned a token for a different user or committee. Run "van auth login".');
  }
  return data.bearerToken;
}
