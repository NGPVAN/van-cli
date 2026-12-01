const createActivistCodes = require('../../dist/commands/activistCodes').default;
const createApiKeyProfiles = require('../../dist/commands/apiKeyProfiles').default;
const createBulkImport = require('../../dist/commands/bulkImport').default;
const createCanvassResponses = require('../../dist/commands/canvassResponses').default;
const createChangedEntityExportJobs = require('../../dist/commands/changedEntityExportJobs').default;
const createCodes = require('../../dist/commands/codes').default;
const createContributions = require('../../dist/commands/contributions').default;
const createCustomFields = require('../../dist/commands/customFields').default;
const createDesignations = require('../../dist/commands/designations').default;
const createTargetedEmails = require('../../dist/commands/targetedEmails').default;
const createEvents = require('../../dist/commands/events').default;
const createExportJobs = require('../../dist/commands/exportJobs').default;
const createFolders = require('../../dist/commands/folders').default;
const createLocations = require('../../dist/commands/locations').default;
const createNotes = require('../../dist/commands/notes').default;
const createPeople = require('../../dist/commands/people').default;
const createSavedLists = require('../../dist/commands/savedLists').default;
const createScores = require('../../dist/commands/scores').default;
const createSignups = require('../../dist/commands/signups').default;
const createStories = require('../../dist/commands/stories').default;
const createSupporterGroups = require('../../dist/commands/supporterGroups').default;
const createSurveyQuestions = require('../../dist/commands/surveyQuestions').default;
const createTargets = require('../../dist/commands/targets').default;

describe('command modules broad coverage', () => {
  let client;

  beforeEach(() => {
    client = {
      get: jest.fn().mockResolvedValue({ items: [] }),
      post: jest.fn().mockResolvedValue({ id: 1 }),
      put: jest.fn().mockResolvedValue({ id: 1 }),
      delete: jest.fn().mockResolvedValue({ ok: true }),
      getAllPaginated: jest.fn().mockResolvedValue([]),
      getPaginated: jest.fn().mockResolvedValue({ items: [] }),
    };
  });

  test('people command methods', async () => {
    const people = createPeople(client);
    await people.get(123, { $expand: 'addresses' });
    await people.list({
      firstName: 'Jane', lastName: 'Doe', middleName: 'Q',
      streetAddress: '1 Main', city: 'Falls Church', stateOrProvince: 'VA',
      zipOrPostalCode: '22043', phoneNumber: '5551112222', phone: '5553334444',
      email: 'jane@example.com', commonName: 'Org', officialName: 'Organization',
      contactMode: 'Person', $orderby: 'Name', $expand: 'Addresses', top: 30, skip: 4,
    });
    await people.quickSearch({ name: 'Jane Doe', top: 10, skip: 2, $orderby: 'Name', $expand: 'addresses' });
    await people.findOrCreate({ firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' });
    await expect(people.findOrCreate({ firstName: 'Only' })).rejects.toThrow(/Required field 'lastName'/);
    await people.create({ firstName: 'Jane', lastName: 'Doe' });
    await people.update(123, { occupation: 'Engineer' });
    await people.delete(123);
    await people.getAll({ firstName: 'J' }, 500);
  });

  test('activist codes / survey questions / contact types / event types / api key profiles / designations', async () => {
    const activist = createActivistCodes(client);
    await activist.list({ top: 20, skip: 1, name: 'code', type: 'person' });
    await activist.get(5);

    const survey = createSurveyQuestions(client);
    await survey.list({ top: 5, skip: 1 });
    await survey.get(99);

    const eventTypes = createEvents(client);
    await eventTypes.listEventTypes({ top: 10, skip: 2 });
    await eventTypes.getEventType(7);

    const apiKeyProfiles = createApiKeyProfiles(client);
    await apiKeyProfiles.get();

    const designations = createDesignations(client);
    await designations.list({ top: 10, skip: 1 });
    await designations.get(1, { expand: 'committees' });
  });

  test('events / signups / notes / stories', async () => {
    const events = createEvents(client);
    await events.list({ top: 20, skip: 1, eventTypeId: 1, eventName: 'Townhall', startDate: '2026-01-01', endDate: '2026-01-31', city: 'Arlington', state: 'VA' });
    await events.get(11, { $expand: 'signups' });
    await events.create({
      eventTypeId: 1, name: 'Townhall', startDate: '2026-01-01', endDate: '2026-01-01',
      locationId: 1, roleId: 2, shiftStartTime: '09:00', shiftEndTime: '17:00',
    });
    await events.update(11, { name: 'Townhall 2' });
    await events.delete(11);

    const signups = createSignups(client);
    await signups.list({ top: 10, skip: 1, eventId: 11, vanId: 100 });
    await signups.get(12);
    await signups.create({ vanId: 100, eventId: 11, eventShiftId: 5, roleId: 2, statusId: 3, locationId: 1 });
    await signups.update(12, { statusId: 4 });
    await signups.delete(12);

    const notes = createNotes(client);
    await notes.list(100, { top: 10, skip: 1 });
    await notes.get(100, 20);
    await notes.create(100, { text: 'hello', noteCategoryId: 5 });
    await notes.update(100, 20, { text: 'updated' });
    await notes.delete(100, 20);

    const stories = createStories(client);
    await stories.get(30);
    client.post.mockResolvedValueOnce({ storyId: 30 });
    await stories.create({
      vanId: 100, title: 'Story', storyText: 'Body', storyStatusId: 1,
      tags: [{ codeId: 101, codeName: 'Volunteer' }], campaignId: 5,
    });
  });

  test('saved lists / folders / targets / supporter groups', async () => {
    const lists = createSavedLists(client);
    await lists.list({ top: 100, skip: 1 });
    await lists.get(1, { $expand: 'people' });

    const folders = createFolders(client);
    await folders.list({ text: 'Field', ids: '1,2', writableOnly: true, top: 10, skip: 1 });
    await folders.get(2);

    const targets = createTargets(client);
    await targets.list({ top: 50, skip: 2, status: 'Ready', type: 'Static' });
    await targets.get(2);
    await targets.subgroups({ targetId: 2 });
    await targets.subgroups({ targetId: 2, minivanFormats: true });

    const groups = createSupporterGroups(client);
    await groups.list({ top: 20, skip: 1 });
    await groups.get(3);
    await groups.create({ name: 'Core', description: 'Core volunteers' });
    await groups.addPerson(3, 100);
    await groups.removePerson(3, 100);
    await groups.delete(3);
  });

  test('remaining modules', async () => {
    const contrib = createContributions(client);
    await contrib.list(100, { top: 10, skip: 1 });
    await contrib.get(1);
    await contrib.create({ vanId: 100, amount: 25, dateReceived: '2026-01-01', designationId: 1, status: 'Approved', paymentType: 'Check' });
    await contrib.update(1, { amount: 30 });

    client.patch = jest.fn().mockResolvedValue([]);
    const customFields = createCustomFields(client);
    await customFields.list();
    await customFields.list({ customFieldsGroupType: 'Contributions' });
    await customFields.get(4);
    await customFields.getPersonValue(100, 4);
    await customFields.getPersonValue({ personId: 'abc', personIdType: 'DWID' }, 4);
    await customFields.setPersonValue({ vanId: 100 }, 4, 'abc');
    await customFields.setPersonValue(100, 4, null);
    await customFields.setPersonValues(100, '4=abc,5=');
    await customFields.setPersonValues(100, [{ customFieldId: 4, value: 7 }]);

    const email = createTargetedEmails(client);
    await email.list({ top: 10, skip: 1 });
    await email.get('msg-foreign-id-123');

    const exportJobs = createExportJobs(client);
    await exportJobs.listExportJobTypes();
    await exportJobs.get(3);
    await exportJobs.create({ savedListId: 1, webhookUrl: 'https://example.com/hook' });

    const changed = createChangedEntityExportJobs(client);
    await changed.listResources();
    await changed.listFields("Contacts");
    await changed.listChangeTypes("Contacts");
    await changed.get(9);
    await changed.create({ resourceType: "Contacts", dateChangedFrom: "2026-01-01" });

    const bulk = createBulkImport(client);
    await bulk.list({ top: 10, skip: 1, status: 'Completed' });
    await bulk.listJobs({ top: 10, skip: 1 });
    await bulk.getJob(2);
    await bulk.createJob({ name: 'Import', importType: 'People', mappings: { firstName: 'First Name' } });
    await bulk.uploadData(2, 'file,csv', { contentType: 'text/csv' });
    await bulk.startJob(2, { dryRun: true });
    await bulk.cancelJob(2);
    await bulk.getJobResults(2, { top: 10, skip: 1 });
    await bulk.getJobErrors(2, { top: 10, skip: 1 });
    await bulk.getAllJobs({ status: 'Completed' }, 500);

    const canvass = createCanvassResponses(client);
    await canvass.list({ top: 10, skip: 1, vanId: 100 });
    await canvass.create({ vanId: 100, resultCodeId: 1, canvassContext: { contactTypeId: 2 } });
    await canvass.inputTypes();
    await canvass.resultCodes();
    await canvass.contactTypes();

    const locations = createLocations(client);
    await locations.list({ top: 10, skip: 1, locationType: 'Office', state: 'VA' });
    await locations.get(12);
    await locations.findOrCreate({ name: 'HQ', city: 'Falls Church', stateOrProvince: 'VA', zipOrPostalCode: '22043' });
    await locations.create({ name: 'HQ', city: 'Falls Church' });
    await locations.delete(12);

    const scores = createScores(client);
    await scores.list({ top: 10, skip: 1 });
    await scores.get(9);
    await scores.getByPerson(100);

    const codes = createCodes(client);
    await codes.list({ top: 10, skip: 1, name: 'Foo', parentCodeId: 1, entityType: '2', codeType: 'SourceCode', supportedEntities: ['Contact'], orderby: 'dateModified', expand: 'supportedEntities' });
    await codes.get(1, { expand: 'supportedEntities' });
    await codes.supportedEntities();
    await codes.isDuplicateName('Foo', { codeType: 'SourceCode' });
    await codes.create({ name: 'Foo', description: 'desc', parentCodeId: 2, codeType: 'SourceCode', campaignId: 5, contactTypeId: 6, revenueStreamId: 7, mailMergeTemplateId: 8, generalLedgerFundId: 9, costCenterId: 10 });
    await codes.update(1, { name: 'Bar', parentCodeId: 2 });
    await codes.delete(1);
  });

  test('validation branches for required fields', async () => {
    await expect(createEvents(client).create({ eventTypeId: 1, name: 'OnlyName', endDate: '2026-01-01', locationId: 1, roleId: 1, shiftStartTime: 'a', shiftEndTime: 'b' })).rejects.toThrow(/startDate/);
    await expect(createContributions(client).create({ vanId: 1, amount: 5 })).rejects.toThrow(/dateReceived/);
    await expect(createNotes(client).create({ vanId: 1 })).rejects.toThrow(/text/);
    await expect(createSignups(client).create({ eventId: 1 })).rejects.toThrow(/vanId/);
    await expect(createStories(client).create({ vanId: 1 })).rejects.toThrow(/title/);
    await expect(createStories(client).create({ vanId: 1, title: 'Story' })).rejects.toThrow(/storyText/);
    await expect(createStories(client).create({ vanId: 1, title: 'Story', storyText: 'Body' })).rejects.toThrow(/storyStatusId/);
    await expect(createBulkImport(client).createJob({ importType: 'People' })).rejects.toThrow(/name/);
    await expect(createCanvassResponses(client).create({})).rejects.toThrow(/vanId/);
    await expect(createLocations(client).create({})).rejects.toThrow(/name/);
    await expect(createLocations(client).findOrCreate({})).rejects.toThrow(/name/);
    await expect(createSupporterGroups(client).create({})).rejects.toThrow(/name/);
    await expect(createCodes(client).create({})).rejects.toThrow(/name/);
    await expect(createChangedEntityExportJobs(client).create({ dateChangedFrom: "2026-01-01" })).rejects.toThrow(/resourceType/);
    await expect(createChangedEntityExportJobs(client).create({ resourceType: "Contacts" })).rejects.toThrow(/dateChangedFrom/);
    await expect(createChangedEntityExportJobs(client).listFields("")).rejects.toThrow(/resourceType/);
    await expect(createChangedEntityExportJobs(client).listChangeTypes()).rejects.toThrow(/resourceType/);
    await expect(createChangedEntityExportJobs(client).get("abc")).rejects.toThrow(/exportJobId/);
    await expect(createCustomFields(client).get('abc')).rejects.toThrow(/customFieldId/);
    await expect(createCustomFields(client).getPersonValue(100)).rejects.toThrow(/customFieldId/);
    await expect(createCustomFields(client).setPersonValue(100, 4)).rejects.toThrow(/value is required/);
    await expect(createCustomFields(client).setPersonValues(100)).rejects.toThrow(/values is required/);
  });

  test('custom fields person-value 404s explain the Contacts-only rule and keep the status', async () => {
    const { VanApiError } = require('../../dist/errors');
    const notFound = () => new VanApiError(404, { errors: [{ code: 'NOT_FOUND' }] });
    client.get.mockRejectedValueOnce(notFound());
    client.put.mockRejectedValueOnce(notFound());
    client.patch = jest.fn().mockRejectedValueOnce(notFound());
    const customFields = createCustomFields(client);

    for (const call of [
      () => customFields.getPersonValue(100, 1715),
      () => customFields.setPersonValue(100, 1715, '2'),
      () => customFields.setPersonValues(100, '1715=2'),
    ]) {
      const error = await call().catch(e => e);
      expect(error).toBeInstanceOf(VanApiError);
      expect(error.status).toBe(404);
      expect(error.data).toEqual({ errors: [{ code: 'NOT_FOUND' }] });
      expect(error.message).toMatch(/only accept editable Contacts custom fields/);
    }

    client.put.mockRejectedValueOnce(new VanApiError(400, null));
    await expect(customFields.setPersonValue(100, 157, 'x')).rejects.toThrow(/^VAN API Error: 400$/);
  });

  test('custom fields validation rules', async () => {
    client.patch = jest.fn();
    const customFields = createCustomFields(client);

    await expect(customFields.list({ customFieldsGroupType: 'People' })).rejects.toThrow(/customFieldsGroupType must be one of/);
    await expect(customFields.getPersonValue(0, 4)).rejects.toThrow(/vanId/);
    await expect(customFields.getPersonValue({}, 4)).rejects.toThrow(/vanId, or personId with personIdType, is required/);
    await expect(customFields.getPersonValue({ vanId: 1, personId: 'x', personIdType: 'DWID' }, 4)).rejects.toThrow(/not both/);
    await expect(customFields.getPersonValue({ personId: 'x' }, 4)).rejects.toThrow(/personIdType/);
    await expect(customFields.getPersonValue({ personId: 'x', personIdType: 'DW-ID' }, 4)).rejects.toThrow(/personIdType/);
    await expect(customFields.getPersonValue({ personIdType: 'DWID' }, 4)).rejects.toThrow(/personId is required/);
    await expect(customFields.setPersonValue(100, 4, true)).rejects.toThrow(/must be a string or number/);
    await expect(customFields.setPersonValue(100, 4, 'x'.repeat(176))).rejects.toThrow(/175 characters/);
    await expect(customFields.setPersonValues(100, [])).rejects.toThrow(/at least one/);
    await expect(customFields.setPersonValues(100, ['x'])).rejects.toThrow(/customFieldId, value/);
    await expect(customFields.setPersonValues(100, '4')).rejects.toThrow(/customFieldId=value pairs/);
    await expect(customFields.setPersonValues(100, '4=a,4=b')).rejects.toThrow(/duplicate: 4/);
    await expect(customFields.setPersonValues(100, 'abc=1')).rejects.toThrow(/customFieldId/);
    await expect(customFields.setPersonValues(100, [{ customFieldId: 4 }])).rejects.toThrow(/value for custom field 4 is required/);

    // The 175-character cap is the single PUT's validator; the batch endpoint has none.
    await customFields.setPersonValues(100, [{ customFieldId: 4, value: 'x'.repeat(176) }]);

    expect(client.get).not.toHaveBeenCalled();
    expect(client.put).not.toHaveBeenCalled();
    expect(client.patch).toHaveBeenCalledTimes(1);
  });

  test('stories create fetches the created story instead of trusting the POST echo', async () => {
    client.post.mockResolvedValueOnce({ storyId: 389, title: null, storyText: null, vanId: 0, storyStatus: null, tags: null, campaignId: null });
    client.get.mockResolvedValueOnce({ storyId: 389, title: 'Story', storyText: 'Body', vanId: 100, storyStatus: { storyStatusId: 1, statusName: 'Open' }, tags: null, campaignId: null });

    const result = await createStories(client).create({ vanId: 100, title: 'Story', storyText: 'Body', storyStatusId: 1 });

    expect(client.get).toHaveBeenCalledWith('/stories/389');
    expect(result).toEqual(expect.objectContaining({ storyId: 389, title: 'Story', storyText: 'Body' }));
  });

  test('stories create throws explicitly instead of GETing /stories/undefined on an empty POST response', async () => {
    client.post.mockResolvedValueOnce(null);
    await expect(createStories(client).create({ vanId: 100, title: 'Story', storyText: 'Body', storyStatusId: 1 }))
      .rejects.toThrow(/storyId/);
    expect(client.get).not.toHaveBeenCalled();
  });

  test('stories create throws explicitly when the POST response omits storyId', async () => {
    client.post.mockResolvedValueOnce({ title: null });
    await expect(createStories(client).create({ vanId: 100, title: 'Story', storyText: 'Body', storyStatusId: 1 }))
      .rejects.toThrow(/storyId/);
    expect(client.get).not.toHaveBeenCalled();
  });

  test('ensures core client methods exercised', () => {
    expect(client.get).toBeDefined();
    expect(client.post).toBeDefined();
    expect(client.put).toBeDefined();
    expect(client.delete).toBeDefined();
  });
});
