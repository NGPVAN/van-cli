export interface AuthConfig {
  domain: string;
  clientId: string;
  audience: string;
}

// Tokens are only ever sent over HTTPS, so a misconfigured or tampered URL can't leak them in the clear.
export function assertHttpsUrl(value: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} is not a valid URL.`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} must use HTTPS.`);
  }
  return value.replace(/\/+$/, '');
}

// The CLI is a public OAuth client (PKCE, no client secret), so once it has these
// values it talks to the identity provider directly instead of proxying every auth
// request through VAN. None of these values are secret.
export async function fetchAuthConfig(loginUrl: string): Promise<AuthConfig> {
  const base = assertHttpsUrl(loginUrl, 'Login URL');
  let res: Response;
  try {
    res = await fetch(`${base}/vanCli/api/v1/authConfig`);
  } catch (err: any) {
    throw new Error(`Failed to reach login server at ${base}: ${err.cause?.message ?? err.message}`);
  }

  if (!res.ok) {
    throw new Error(`Failed to get auth configuration from server (${res.status})`);
  }

  const config = (await res.json()) as AuthConfig;
  return { ...config, domain: assertHttpsUrl(config.domain, 'Identity provider domain') };
}
