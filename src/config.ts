import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import { saveSecrets, loadSecrets, deleteSecrets } from './secretStore';

export interface ProfileData {
  api_key?: string;
  app_name?: string;
  [key: string]: string | undefined;
}

export const CALLBACK_PORT = 7890;

export interface ConfigData {
  [sectionName: string]: ProfileData;
}

// The working directory is never searched, so a cloned repo can't supply its own API key; use VAN_CONFIG_PATH instead.
export function getConfigPath(): string {
  if (process.env.VAN_CONFIG_PATH) {
    return process.env.VAN_CONFIG_PATH;
  }

  return path.join(os.homedir(), '.van', 'config');
}

// A profile whose API key lives in the OS secret store has `api_key_store = os:<id>` in place of api_key.
export const API_KEY_STORE_FIELD = 'api_key_store';
const API_KEY_STORE_PREFIX = 'os:';

function apiKeySecretName(id: string): string {
  return `apikey:${id}`;
}

function storedKeyId(profile: ProfileData | undefined): string | null {
  const marker = profile?.[API_KEY_STORE_FIELD];
  return marker?.startsWith(API_KEY_STORE_PREFIX) ? marker.slice(API_KEY_STORE_PREFIX.length) : null;
}

export function isApiKeyInSecretStore(profile: ProfileData | undefined): boolean {
  return storedKeyId(profile) !== null;
}

// Stores an API key under a new ID, so the config file carries its own reference wherever it moves.
async function storeApiKey(apiKey: string): Promise<string | null> {
  const id = crypto.randomBytes(16).toString('hex');
  return (await saveSecrets(apiKeySecretName(id), { apiKey })) ? `${API_KEY_STORE_PREFIX}${id}` : null;
}

// Saves a profile with its API key in the OS secret store, or in the file when no store is available.
export async function saveProfile(name: string, apiKey: string, fields: ProfileData = {}): Promise<boolean> {
  const marker = await storeApiKey(apiKey);
  const config = loadConfig();
  const previousId = storedKeyId(config[name]);
  const { api_key: _apiKey, [API_KEY_STORE_FIELD]: _marker, ...rest } = fields;
  config[name] = marker ? { ...rest, [API_KEY_STORE_FIELD]: marker } : { ...rest, api_key: apiKey };
  saveConfig(config);
  if (previousId) await deleteSecrets(apiKeySecretName(previousId));
  return marker !== null;
}

// Returns the profile with its API key filled in, moving a plaintext key in ~/.van/config into the OS secret store.
export async function getProfileWithApiKey(name = 'default'): Promise<ProfileData | undefined> {
  const config = loadConfig();
  const profile = config[name];
  if (!profile) return undefined;

  const id = storedKeyId(profile);
  if (id) {
    const secret = await loadSecrets<{ apiKey?: string }>(apiKeySecretName(id));
    if (!secret?.apiKey) {
      throw new Error(`The API key for profile "${name}" is missing from the OS secret store. Run "van config add ${name} --api-key <key>" again.`);
    }
    const { [API_KEY_STORE_FIELD]: _marker, ...rest } = profile;
    return { ...rest, api_key: secret.apiKey };
  }

  // A VAN_CONFIG_PATH file may be shared with other machines, so only the default file is migrated.
  if (profile.api_key && !process.env.VAN_CONFIG_PATH) {
    const marker = await storeApiKey(profile.api_key);
    if (marker) {
      const { api_key: apiKey, ...rest } = profile;
      config[name] = { ...rest, [API_KEY_STORE_FIELD]: marker };
      saveConfig(config);
      process.stderr.write(`Moved the API key for profile "${name}" from ${getConfigPath()} into the OS secret store.\n`);
      return { ...rest, api_key: apiKey };
    }
  }

  return profile;
}

// Removes a profile and any API key it kept in the OS secret store.
export async function deleteProfile(name: string): Promise<boolean> {
  const id = storedKeyId(loadConfig()[name]);
  const removed = removeProfile(name);
  if (removed && id) await deleteSecrets(apiKeySecretName(id));
  return removed;
}

// Copies a profile to [default], giving [default] its own copy of a stored API key.
export async function makeDefaultProfile(name: string): Promise<boolean> {
  const source = await getProfileWithApiKey(name);
  if (!source) return false;
  if (!source.api_key) return setDefaultProfile(name);
  await saveProfile('default', source.api_key, source);
  return true;
}

export function parseIni(text: string): ConfigData {
  const config: ConfigData = {};
  let currentSection: string | null = null;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();

    if (!line || line.startsWith('#')) continue;

    const sectionMatch = line.match(/^\[(.+)\]$/);
    if (sectionMatch) {
      const raw = sectionMatch[1].trim();
      if (raw === 'default') {
        currentSection = 'default';
      } else if (raw.startsWith('profile ')) {
        currentSection = raw.slice('profile '.length).trim();
      } else {
        currentSection = raw;
      }
      if (!config[currentSection]) config[currentSection] = {};
      continue;
    }

    if (currentSection) {
      const eqIndex = line.indexOf('=');
      if (eqIndex > 0) {
        const key = line.slice(0, eqIndex).trim();
        const value = line.slice(eqIndex + 1).trim();
        config[currentSection][key] = value;
      }
    }
  }

  return config;
}

export function serializeIni(config: ConfigData): string {
  const lines: string[] = [];

  // Write [default] first if it exists
  if (config.default) {
    lines.push('[default]');
    for (const [key, value] of Object.entries(config.default)) {
      if (value !== undefined) lines.push(`${key} = ${value}`);
    }
  }

  for (const [section, data] of Object.entries(config)) {
    if (section === 'default') continue;
    if (lines.length > 0) lines.push('');
    lines.push(`[profile ${section}]`);
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) lines.push(`${key} = ${value}`);
    }
  }

  lines.push(''); // trailing newline
  return lines.join('\n');
}

export function loadConfig(): ConfigData {
  const configPath = getConfigPath();
  try {
    const text = fs.readFileSync(configPath, 'utf-8');
    return parseIni(text);
  } catch (err: any) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

export function saveConfig(config: ConfigData): void {
  const configPath = getConfigPath();
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(configPath, serializeIni(config), { mode: 0o600 });
}

export function getProfile(name?: string): ProfileData | undefined {
  const config = loadConfig();
  return config[name || 'default'];
}

export function listProfiles(): string[] {
  const config = loadConfig();
  return Object.keys(config);
}

export function addProfile(name: string, apiKey: string, appName?: string): void {
  const config = loadConfig();
  config[name] = { api_key: apiKey };
  if (appName) config[name].app_name = appName;
  saveConfig(config);
}

export function removeProfile(name: string): boolean {
  const config = loadConfig();
  if (!config[name]) return false;
  delete config[name];
  saveConfig(config);
  return true;
}

export function setDefaultProfile(name: string): boolean {
  const config = loadConfig();
  const source = config[name];
  if (!source) return false;
  config.default = { ...source };
  saveConfig(config);
  return true;
}

export function maskApiKey(key: string): string {
  if (key.length <= 4) return key;
  return '*'.repeat(key.length - 4) + key.slice(-4);
}

export function checkConfigPermissions(): string | null {
  const configPath = getConfigPath();
  try {
    const stat = fs.statSync(configPath);
    const mode = stat.mode & 0o777;
    if (mode & 0o044) {
      return `Warning: Config file ${configPath} has overly permissive permissions (${mode.toString(8)}). Consider running: chmod 600 ${configPath}`;
    }
  } catch {
    // file doesn't exist yet, that's fine
  }
  return null;
}
