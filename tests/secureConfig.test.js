const fs = require('fs');
const os = require('os');
const path = require('path');

const mockStore = new Map();
let mockStoreAvailable = true;
jest.mock('../dist/secretStore', () => ({
  saveSecrets: jest.fn(async (key, value) => {
    if (!mockStoreAvailable) return false;
    mockStore.set(key, value);
    return true;
  }),
  loadSecrets: jest.fn(async (key) => mockStore.get(key) ?? null),
  deleteSecrets: jest.fn(async (key) => { mockStore.delete(key); }),
}));

const { saveProfile, getProfileWithApiKey, deleteProfile, makeDefaultProfile, loadConfig } = require('../dist/config');

describe('API keys in the OS secret store', () => {
  let tmpDir;
  let configPath;
  let originalConfigPath;

  beforeEach(() => {
    mockStore.clear();
    mockStoreAvailable = true;
    originalConfigPath = process.env.VAN_CONFIG_PATH;
    delete process.env.VAN_CONFIG_PATH;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'van-secure-config-'));
    configPath = path.join(tmpDir, '.van', 'config');
    jest.spyOn(os, 'homedir').mockReturnValue(tmpDir);
    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalConfigPath === undefined) delete process.env.VAN_CONFIG_PATH;
    else process.env.VAN_CONFIG_PATH = originalConfigPath;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeConfig(text) {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, text);
  }

  it('writes a marker, not the key, to the config file', async () => {
    await expect(saveProfile('prod', 'secret-key|1', { app_name: 'my_app' })).resolves.toBe(true);

    const text = fs.readFileSync(configPath, 'utf-8');
    expect(text).not.toContain('secret-key');
    expect(text).toMatch(/api_key_store = os:[0-9a-f]{32}/);
    await expect(getProfileWithApiKey('prod')).resolves.toEqual({ api_key: 'secret-key|1', app_name: 'my_app' });
  });

  it('still finds the key after the config file moves', async () => {
    await saveProfile('prod', 'secret-key|1');
    const moved = path.join(tmpDir, 'moved-config');
    fs.renameSync(configPath, moved);
    process.env.VAN_CONFIG_PATH = moved;

    await expect(getProfileWithApiKey('prod')).resolves.toEqual({ api_key: 'secret-key|1' });
  });

  it('falls back to the file when no secret store is available', async () => {
    mockStoreAvailable = false;
    await expect(saveProfile('prod', 'secret-key|1')).resolves.toBe(false);

    expect(loadConfig().prod).toEqual({ api_key: 'secret-key|1' });
  });

  it('moves a plaintext key in ~/.van/config into the secret store the first time it is read', async () => {
    writeConfig('[default]\napi_key = typed-key|1\napp_name = my_app\n');

    await expect(getProfileWithApiKey('default')).resolves.toEqual({ api_key: 'typed-key|1', app_name: 'my_app' });

    expect(fs.readFileSync(configPath, 'utf-8')).not.toContain('typed-key');
    await expect(getProfileWithApiKey('default')).resolves.toEqual({ api_key: 'typed-key|1', app_name: 'my_app' });
  });

  it('leaves a VAN_CONFIG_PATH file untouched, since it may be shared', async () => {
    const shared = path.join(tmpDir, 'shared-config');
    fs.writeFileSync(shared, '[default]\napi_key = shared-key|1\n');
    process.env.VAN_CONFIG_PATH = shared;

    await expect(getProfileWithApiKey('default')).resolves.toEqual({ api_key: 'shared-key|1' });
    expect(fs.readFileSync(shared, 'utf-8')).toContain('shared-key');
    expect(mockStore.size).toBe(0);
  });

  it('says the key is missing from the secret store when only the marker is left', async () => {
    writeConfig('[profile prod]\napi_key_store = os:0123456789abcdef0123456789abcdef\n');

    await expect(getProfileWithApiKey('prod')).rejects.toThrow('missing from the OS secret store');
  });

  it('removes the stored key with the profile, and replaces it on update', async () => {
    await saveProfile('prod', 'first|1');
    await saveProfile('prod', 'second|1');
    expect(mockStore.size).toBe(1);

    await expect(deleteProfile('prod')).resolves.toBe(true);
    expect(mockStore.size).toBe(0);
    expect(loadConfig().prod).toBeUndefined();
  });

  it('copies a stored key and the other fields when a profile becomes the default', async () => {
    await saveProfile('prod', 'secret-key|1', { app_name: 'my_app', region: 'east' });
    await expect(makeDefaultProfile('prod')).resolves.toBe(true);

    await expect(getProfileWithApiKey('default')).resolves.toEqual({ api_key: 'secret-key|1', app_name: 'my_app', region: 'east' });
    await expect(makeDefaultProfile('missing')).resolves.toBe(false);
  });
});
