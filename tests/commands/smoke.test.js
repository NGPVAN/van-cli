const createPeople = require('../../dist/commands/people').default;
const createEvents = require('../../dist/commands/events').default;
const createSavedLists = require('../../dist/commands/savedLists').default;
const createExportJobs = require('../../dist/commands/exportJobs').default;
const createCustomFields = require('../../dist/commands/customFields').default;
const createFolders = require('../../dist/commands/folders').default;
const createContributions = require('../../dist/commands/contributions').default;
const createSignups = require('../../dist/commands/signups').default;
const createNotes = require('../../dist/commands/notes').default;
const createScores = require('../../dist/commands/scores').default;
const createTargets = require('../../dist/commands/targets').default;
const createStories = require('../../dist/commands/stories').default;
const createTargetedEmails = require('../../dist/commands/targetedEmails').default;
const createBulkImport = require('../../dist/commands/bulkImport').default;
const createChangedEntityExportJobs = require('../../dist/commands/changedEntityExportJobs').default;
const createLocations = require('../../dist/commands/locations').default;
const createSupporterGroups = require('../../dist/commands/supporterGroups').default;

describe('command module wiring tests', () => {
  let client;

  beforeEach(() => {
    client = {
      get: jest.fn().mockResolvedValue({ items: [] }),
      post: jest.fn().mockResolvedValue({ id: 1 }),
      put: jest.fn().mockResolvedValue({ id: 1 }),
      delete: jest.fn().mockResolvedValue({}),
      getAllPaginated: jest.fn().mockResolvedValue([]),
    };
  });

  it('supports representative method calls across modules', async () => {
    await createPeople(client).list({ firstName: 'Jane' });
    await createPeople(client).quickSearch({ name: 'Jane Doe' });
    await createPeople(client).findOrCreate({ firstName: 'Jane', lastName: 'Doe' });
    await createEvents(client).list({ top: 10, skip: 0 });
    await createExportJobs(client).create({ savedListId: 11, webhookUrl: 'https://hooks.example.com/van' });
    await createContributions(client).get(9);
    await createSignups(client).create({ eventId: 4, vanId: 5, eventShiftId: 3, roleId: 3, statusId: 5, locationId: 3 });
    await createNotes(client).create(4, { text: 'note' });
    await createScores(client).getByPerson(3);
    await createTargets(client).list({ targetType: 'Voter' });
    client.post.mockResolvedValueOnce({ storyId: 1 });
    await createStories(client).create({ vanId: 1, title: 'Story', storyText: 'story', storyStatusId: 1 });
    await createTargetedEmails(client).list({ top: 10, skip: 0 });
    await createBulkImport(client).createJob({ name: 'Import 1', importType: 'People', mappings: { firstName: 'First Name' } });
    await createChangedEntityExportJobs(client).create({ resourceType: 'Contacts', dateChangedFrom: '2026-01-01' });
    await createLocations(client).list({ name: 'Boston' });
    await createSupporterGroups(client).create({ name: 'Core Team' });

    expect(client.post).toHaveBeenCalled();
    expect(client.get).toHaveBeenCalled();
  });

  it('custom-fields list and get send the group type and id only', async () => {
    const customFields = createCustomFields(client);
    await customFields.list();
    await customFields.list({ customFieldsGroupType: ' contributions ', top: 10, fieldType: 'Text' });
    await customFields.get('157');

    expect(client.get).toHaveBeenNthCalledWith(1, '/customFields', {});
    expect(client.get).toHaveBeenNthCalledWith(2, '/customFields', { customFieldsGroupType: 'Contributions' });
    expect(client.get).toHaveBeenNthCalledWith(3, '/customFields/157');
  });

  it('custom-fields person-value methods build the vanId and personIdType:personId paths', async () => {
    const customFields = createCustomFields(client);
    await customFields.getPersonValue('101234', '157');
    await customFields.getPersonValue({ vanId: 101234, personId: '', personIdType: undefined }, 157);
    await customFields.getPersonValue({ personId: ' a/b:c ', personIdType: 'DWID' }, 157);

    expect(client.get).toHaveBeenNthCalledWith(1, '/people/101234/customFields/157');
    expect(client.get).toHaveBeenNthCalledWith(2, '/people/101234/customFields/157');
    expect(client.get).toHaveBeenNthCalledWith(3, '/people/DWID:a%2Fb%3Ac/customFields/157');
  });

  it('custom-fields set-value sends only { value }, as a string or null', async () => {
    const customFields = createCustomFields(client);
    await customFields.setPersonValue({ vanId: 101234, customFieldId: 999, value: 'ignored', customField: { customFieldId: 1 } }, 157, 42);
    await customFields.setPersonValue(101234, 158, 'Blue');
    await customFields.setPersonValue(101234, 160, null);
    await customFields.setPersonValue(101234, 161, '');

    expect(client.put).toHaveBeenNthCalledWith(1, '/people/101234/customFields/157', { value: '42' });
    expect(client.put).toHaveBeenNthCalledWith(2, '/people/101234/customFields/158', { value: 'Blue' });
    expect(client.put).toHaveBeenNthCalledWith(3, '/people/101234/customFields/160', { value: null });
    expect(client.put).toHaveBeenNthCalledWith(4, '/people/101234/customFields/161', { value: null });
  });

  it('custom-fields set-values PATCHes a normalized array from pairs or objects', async () => {
    client.patch = jest.fn().mockResolvedValue([]);
    const customFields = createCustomFields(client);
    await customFields.setPersonValues(101234, ' 157=42, 158 = a=b ,160= ,162=');
    await customFields.setPersonValues({ personId: 'X1', personIdType: 'DWID' }, [
      { customFieldId: '157', value: 42, customField: { customFieldId: 157 } },
      { customFieldId: 161, value: ' Has, commas ' },
      { customFieldId: 160, value: null },
      { customFieldId: 162, value: '' },
    ]);

    // String pairs are trimmed, and an empty value clears.
    expect(client.patch).toHaveBeenNthCalledWith(1, '/people/101234/customFields/batch', [
      { customFieldId: 157, value: '42' },
      { customFieldId: 158, value: 'a=b' },
      { customFieldId: 160, value: null },
      { customFieldId: 162, value: null },
    ]);
    // Array values are kept exact, apart from "" clearing.
    expect(client.patch).toHaveBeenNthCalledWith(2, '/people/DWID:X1/customFields/batch', [
      { customFieldId: 157, value: '42' },
      { customFieldId: 161, value: ' Has, commas ' },
      { customFieldId: 160, value: null },
      { customFieldId: 162, value: null },
    ]);
  });

  it('export-jobs create always includes type:4 in the POST body', async () => {
    await createExportJobs(client).create({ savedListId: 42, webhookUrl: 'https://hooks.example.com/van' });

    expect(client.post).toHaveBeenCalledWith('/exportJobs', expect.objectContaining({
      savedListId: 42,
      type: 4,
      webhookUrl: 'https://hooks.example.com/van',
    }));
  });

  it('export-jobs create respects a caller-supplied type', async () => {
    await createExportJobs(client).create({ savedListId: 42, type: 7, webhookUrl: 'https://hooks.example.com/van' });

    expect(client.post).toHaveBeenCalledWith('/exportJobs', expect.objectContaining({ type: 7 }));
  });

  it('export-jobs create wraps ids in objects and sends only known input properties', async () => {
    await createExportJobs(client).create({
      savedListId: '42', webhookUrl: 'https://hooks.example.com/van',
      surveyQuestionIds: ' 12, 34 ,56', activistCodeIds: '7', customFieldIds: [8], districtFieldIds: '9',
      exportJobId: 1, status: 'Completed', downloadUrl: 'x', canvassFileRequestId: 1, surveyQuestions: [{ surveyQuestionId: 99 }],
    });

    expect(client.post).toHaveBeenCalledWith('/exportJobs', {
      savedListId: 42,
      type: 4,
      webhookUrl: 'https://hooks.example.com/van',
      surveyQuestions: [{ surveyQuestionId: 12 }, { surveyQuestionId: 34 }, { surveyQuestionId: 56 }],
      activistCodes: [{ activistCodeId: 7 }],
      customFields: [{ customFieldId: 8 }],
      districtFields: [{ districtFieldId: 9 }],
    });
  });

  it('export-jobs create leaves out id lists that are not given', async () => {
    await createExportJobs(client).create({ savedListId: 42, webhookUrl: 'https://hooks.example.com/van', districtFieldIds: '9' });

    expect(client.post).toHaveBeenCalledWith('/exportJobs', {
      savedListId: 42, type: 4, webhookUrl: 'https://hooks.example.com/van', districtFields: [{ districtFieldId: 9 }],
    });
  });

  it('export-jobs create allows at most 10 ids across all lists', async () => {
    const base = { savedListId: 42, webhookUrl: 'https://hooks.example.com/van', surveyQuestionIds: '1,2,3,4,5', activistCodeIds: '1,2,3,4,5' };
    await createExportJobs(client).create(base);
    await expect(createExportJobs(client).create({ ...base, districtFieldIds: '1' })).rejects.toThrow(/At most 10 ids .* got 11/);
    expect(client.post).toHaveBeenCalledTimes(1);
  });

  it('export-jobs responses drop canvassFileRequest* aliases and lead with exportJobId/status', async () => {
    client.get.mockResolvedValueOnce({ canvassFileRequestId: 5, canvassFileRequestGuid: 'g', exportJobGuid: 'g', downloadUrl: null, status: 'Error', errorCode: 'NoRecords', exportJobId: 5 });

    const job = await createExportJobs(client).get(5);

    expect(client.get).toHaveBeenCalledWith('/exportJobs/5');
    expect(Object.keys(job)).toEqual(['exportJobId', 'status', 'errorCode', 'downloadUrl', 'exportJobGuid']);
  });

  it('export-jobs responses omit errorCode unless status is Error', async () => {
    client.get.mockResolvedValueOnce({ exportJobId: 6, status: 'Completed', errorCode: null, downloadUrl: 'https://dl', exportJobGuid: 'g' });

    const job = await createExportJobs(client).get(6);

    expect(job).toEqual({ exportJobId: 6, status: 'Completed', downloadUrl: 'https://dl', exportJobGuid: 'g' });
    expect(Object.keys(job)).toEqual(['exportJobId', 'status', 'downloadUrl', 'exportJobGuid']);
  });

  it('changed-entity-exports lookups and get call the documented paths', async () => {
    const changed = createChangedEntityExportJobs(client);
    await changed.listResources();
    await changed.listFields(' Contacts ');
    await changed.listChangeTypes('Contacts/Activist Codes');
    await changed.get('9');

    expect(client.get).toHaveBeenNthCalledWith(1, '/changedEntityExportJobs/resources');
    expect(client.get).toHaveBeenNthCalledWith(2, '/changedEntityExportJobs/fields/Contacts');
    expect(client.get).toHaveBeenNthCalledWith(3, '/changedEntityExportJobs/changeTypes/Contacts%2FActivist%20Codes');
    expect(client.get).toHaveBeenNthCalledWith(4, '/changedEntityExportJobs/9');
  });

  it('changed-entity-exports create sends only resourceType and dateChangedFrom when nothing else is given', async () => {
    await createChangedEntityExportJobs(client).create({ resourceType: 'Contacts', dateChangedFrom: '2026-01-01' });

    expect(client.post).toHaveBeenCalledWith('/changedEntityExportJobs', { resourceType: 'Contacts', dateChangedFrom: '2026-01-01' });
  });

  it('changed-entity-exports create normalizes every option and sends only known input properties', async () => {
    await createChangedEntityExportJobs(client).create({
      resourceType: 'ContactsActivistCodes',
      dateChangedFrom: '2026-09-01T00:00:00Z',
      dateChangedTo: '2026-10-01T12:30:00-04:00',
      requestedIds: '1, 2,3',
      requestedFields: ' Prefix,DateCreated ',
      requestedCustomFieldIds: [7],
      requestedActivistCodeIds: '44,45',
      excludeChangesFromUserIds: '501',
      excludeChangesFromSelf: true,
      includeInactive: 'false',
      contactMode: 'Person',
      savedListId: '12',
      fileSizeKbLimit: '5000',
      exportJobId: 1, jobStatus: 'Complete', files: [], webhookUrl: 'https://example.com/hook',
    });

    expect(client.post).toHaveBeenCalledWith('/changedEntityExportJobs', {
      resourceType: 'ContactsActivistCodes',
      dateChangedFrom: '2026-09-01T00:00:00Z',
      dateChangedTo: '2026-10-01T12:30:00-04:00',
      requestedIds: [1, 2, 3],
      requestedFields: ['Prefix', 'DateCreated'],
      requestedCustomFieldIds: [7],
      requestedActivistCodeIds: [44, 45],
      excludeChangesFromUserIds: [501],
      excludeChangesFromSelf: true,
      includeInactive: false,
      contactMode: 1,
      savedListId: 12,
      fileSizeKbLimit: 5000,
    });
  });

  it('changed-entity-exports create rejects windows VAN would reject', async () => {
    const changed = createChangedEntityExportJobs(client);
    const base = { resourceType: 'Contacts' };
    await expect(changed.create({ ...base, dateChangedFrom: '10/01/2026' })).rejects.toThrow(/dateChangedFrom must be a date/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-02-30T25:00:00Z' })).rejects.toThrow(/dateChangedFrom must be a date/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-02-30' })).rejects.toThrow(/dateChangedFrom must be a date/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-02-30T00:00:00Z' })).rejects.toThrow(/dateChangedFrom must be a date/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-01-01', dateChangedTo: '2026-04-31' })).rejects.toThrow(/dateChangedTo must be a date/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-02-01', dateChangedTo: '2026-02-01' })).rejects.toThrow(/must be after/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-01-01', dateChangedTo: '2026-04-02' })).rejects.toThrow(/90 days or less/);
    await expect(changed.create({ ...base, dateChangedFrom: '2026-01-01', dateChangedTo: '2999-01-01' })).rejects.toThrow(/future/);
    await changed.create({ ...base, dateChangedFrom: '2026-01-01', dateChangedTo: '2026-04-01' });
    expect(client.post).toHaveBeenCalledTimes(1);
  });

  it('changed-entity-exports create validates option ranges before sending', async () => {
    const changed = createChangedEntityExportJobs(client);
    const base = { resourceType: 'Contacts', dateChangedFrom: '2026-01-01' };
    await expect(changed.create({ ...base, fileSizeKbLimit: 999 })).rejects.toThrow(/fileSizeKbLimit must be an integer between 1000 and 100000/);
    await expect(changed.create({ ...base, contactMode: 4 })).rejects.toThrow(/contactMode/);
    await expect(changed.create({ ...base, contactMode: 'People' })).rejects.toThrow(/contactMode/);
    await expect(changed.create({ ...base, contactMode: 'toString' })).rejects.toThrow(/contactMode/);
    await expect(changed.create({ ...base, contactMode: 'constructor' })).rejects.toThrow(/contactMode/);
    await expect(changed.create({ ...base, requestedFields: 'Prefix,,DateCreated' })).rejects.toThrow(/requestedFields/);
    await expect(changed.create({ ...base, requestedIds: '1,x' })).rejects.toThrow(/requestedIds/);
    await expect(changed.create({ ...base, includeInactive: 'yes' })).rejects.toThrow(/includeInactive/);
    const tooManyUsers = Array.from({ length: 21 }, (_, i) => i + 1).join(',');
    await expect(changed.create({ ...base, excludeChangesFromUserIds: tooManyUsers })).rejects.toThrow(/at most 20/);
    expect(client.post).not.toHaveBeenCalled();
  });

  it('maps saved-lists list filters to /savedLists query params', async () => {
    await createSavedLists(client).list({ text: 'Door', folderId: '12', maxDoorCount: '0', maxPeopleCount: '250', isFollowed: 'false', top: '100', skip: '20' });

    expect(client.get).toHaveBeenCalledWith('/savedLists', {
      $top: 100, $skip: 20, text: 'Door', folderId: 12, maxDoorCount: 0, maxPeopleCount: 250, isFollowed: false,
    });
    await expect(createSavedLists(client).list({ top: '101' })).rejects.toThrow(/top must be an integer between 1 and 100/);
  });

  it('maps folders list ids to a single comma-delimited query value', async () => {
    await createFolders(client).list({ ids: '1, 2,3', writableOnly: true });
    await createFolders(client).list({ writableOnly: false });

    expect(client.get).toHaveBeenNthCalledWith(1, '/folders', { $top: 50, $skip: 0, ids: '1,2,3', writableOnly: true });
    expect(client.get).toHaveBeenNthCalledWith(2, '/folders', { $top: 50, $skip: 0 });
  });

  it('maps people quickSearch params to /people/quickSearch', async () => {
    await createPeople(client).quickSearch({ name: 'Jane Doe', $expand: 'emails,phones' });

    expect(client.get).toHaveBeenCalledWith('/people/quickSearch', {
      name: 'Jane Doe',
      $expand: 'emails,phones'
    });
  });
});
