const { VanApi, VanApiClient } = require('../dist/index');
const { assertSafeEndpoint } = require('../dist/client');
const { VanValidationError } = require('../dist/errors');

describe('assertSafeEndpoint', () => {
  it.each([
    '/people',
    '/people/123/activistCodes',
    '/changedEntityExportJobs/fields/Contacts%20Activity',
    '/people/DWID:123',
    '/people/',
    `/changedEntityExportJobs/fields/${encodeURIComponent("Contacts (Bob's)!*")}`,
    '/email/message/a+b@c,d=e;f',
  ])('accepts %s', (endpoint) => {
    expect(() => assertSafeEndpoint(endpoint)).not.toThrow();
  });

  it.each([
    'people',
    '/people/../../x',
    '/people/./1',
    '/people/%2e%2e/x',
    '/people/..%2Fx',
    '/people/1?$top=1',
    '/people/1#frag',
    '/people/1\\..\\x',
    '/people//1',
    '/people/1 2',
    '/people/%E0%A4%A',
  ])('rejects %s', (endpoint) => {
    expect(() => assertSafeEndpoint(endpoint)).toThrow(VanValidationError);
  });
});

describe('VanApiClient path guard', () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sends no request for a path that leaves the endpoint', async () => {
    const client = new VanApiClient({ bearerToken: 'tok' });
    await expect(client.get('/email/message/../../people/1')).rejects.toThrow(VanValidationError);
    await expect(client.post('/people/1/../../codes', {})).rejects.toThrow(VanValidationError);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('checks dry runs too', async () => {
    const client = new VanApiClient({ bearerToken: 'tok', dryRun: true });
    await expect(client.delete('/codes/../people')).rejects.toThrow(VanValidationError);
  });

  it('keeps a targeted email ID inside its own path', async () => {
    const api = new VanApi({ bearerToken: 'tok' });
    await expect(api.targetedEmails.get('../../people/1')).rejects.toThrow(VanValidationError);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
