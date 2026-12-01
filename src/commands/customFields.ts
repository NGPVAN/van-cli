// @ts-nocheck

import type { VanApiClientLike } from '../types';
import { VanApiError, VanValidationError } from '../errors';
import { validatePositiveInt } from '../validation';

/**
 * Custom Fields API endpoints
 * Reads custom field definitions, and reads and writes a person's custom field values
 */

// customFieldsGroupType names (VAN's CustomFieldsGroupType enum). VAN defaults to Contacts and
// returns 403 for a group type the caller can't view.
const GROUP_TYPES = ['Contacts', 'ContactsCommittees', 'Organizations', 'OrganizationsContacts', 'Contributions', 'Disbursements'];

// PersonCustomFieldDtoValidator caps a single PUT's value; the batch endpoint has no such cap.
const MAX_VALUE_LENGTH = 175;

// The {personIdType}:{personId} route only matches an alphanumeric id type.
const PERSON_ID_TYPE_PATTERN = /^[A-Za-z0-9]+$/;

function validateGroupType(value: unknown): string {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const match = GROUP_TYPES.find(name => name.toLowerCase() === text);
  if (!match) {
    throw new VanValidationError(`customFieldsGroupType must be one of ${GROUP_TYPES.join(', ')}, got: "${value}"`);
  }
  return match;
}

/**
 * Build the /people/... path prefix from a VAN ID, or from { vanId } or { personId, personIdType }
 * where personIdType is a built-in id type (e.g. DWID) or an external id type.
 */
function personPath(person: unknown): string {
  if (!person || typeof person !== 'object') {
    return `/people/${validatePositiveInt(person, 'vanId')}`;
  }

  const has = key => person[key] !== undefined && person[key] !== null && person[key] !== '';
  if (has('vanId')) {
    if (has('personId') || has('personIdType')) {
      throw new VanValidationError('Pass either vanId, or personId with personIdType, not both');
    }
    return `/people/${validatePositiveInt(person.vanId, 'vanId')}`;
  }
  if (!has('personId') && !has('personIdType')) {
    throw new VanValidationError('vanId, or personId with personIdType, is required');
  }

  const type = typeof person.personIdType === 'string' ? person.personIdType.trim() : '';
  if (!PERSON_ID_TYPE_PATTERN.test(type)) {
    throw new VanValidationError(`personIdType must be a letters-and-digits id type (e.g. DWID) when personId is given, got: "${person.personIdType ?? ''}"`);
  }
  const id = person.personId === undefined || person.personId === null ? '' : String(person.personId).trim();
  if (id === '') {
    throw new VanValidationError('personId is required when personIdType is given');
  }
  return `/people/${encodeURIComponent(type)}:${encodeURIComponent(id)}`;
}

// The person-value endpoints return a bare 404 both for a missing person and for a field they
// won't write: one outside a Contacts group (e.g. a Contributions field), not editable, or
// computed by VAN (effective or district-assigned). Say so, keeping the status and response data.
async function withNotFoundHint(request: Promise<unknown>): Promise<unknown> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof VanApiError && error.status === 404) {
      throw new VanApiError(404, error.data,
        `${error.message}: person or custom field not found. These endpoints only accept editable Contacts custom fields; ` +
        'a field of any other group type (e.g. Contributions, Organizations) returns 404 (check customFieldGroupType and isEditable with: van custom-fields get <id>)');
    }
    throw error;
  }
}

// VAN takes every value as a string: the option id for dropdown and boolean fields, otherwise the
// literal value. null or "" clears the field: VAN rejects "" on dropdown, boolean, date and number
// fields, and already reads "" back as null on text fields.
function normalizeValue(value: unknown, label: string): string | null {
  if (value === null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') return value;
  if (value === undefined) {
    throw new VanValidationError(`${label} is required (null clears the field)`);
  }
  throw new VanValidationError(`${label} must be a string or number, or null to clear the field, got: "${value}"`);
}

/**
 * Parse batch values from "12=3,14=hello" (values are trimmed; an empty value, as in "12=",
 * clears that field) or from an array of { customFieldId, value }, whose values are kept exact.
 * Only customFieldId and value are kept.
 */
function parseBatchValues(values: unknown): Array<{ customFieldId: number; value: string | null }> {
  let items;
  if (Array.isArray(values)) {
    items = values.map((item) => {
      if (!item || typeof item !== 'object') {
        throw new VanValidationError('values must be a list of { customFieldId, value } objects');
      }
      return { customFieldId: item.customFieldId, value: item.value };
    });
  } else if (typeof values === 'string' && values.trim() !== '') {
    items = values.split(',').map((entry) => {
      const separator = entry.indexOf('=');
      if (separator < 0) {
        throw new VanValidationError(`values must be comma-separated customFieldId=value pairs, got: "${entry.trim()}"`);
      }
      return { customFieldId: entry.slice(0, separator).trim(), value: entry.slice(separator + 1).trim() };
    });
  } else {
    throw new VanValidationError('values is required: comma-separated customFieldId=value pairs, e.g. "12=3,14=hello"');
  }

  if (items.length === 0) {
    throw new VanValidationError('values must contain at least one custom field');
  }

  const parsed = items.map(item => ({
    customFieldId: validatePositiveInt(item.customFieldId, 'customFieldId'),
    value: normalizeValue(item.value, `value for custom field ${item.customFieldId}`),
  }));

  const ids = parsed.map(item => item.customFieldId);
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate !== undefined) {
    throw new VanValidationError(`values must not set the same custom field twice, got duplicate: ${duplicate}`);
  }

  return parsed;
}

const create = function(client: VanApiClientLike) {
  return {
    /**
     * List the custom fields of one group type, with their dropdown options (availableValues)
     * @param {Object} options - Optional parameters
     * @param {string} options.customFieldsGroupType - Contacts (default), Contributions, Disbursements, ...
     * @returns {Promise<Object[]>} Custom field objects (not paged)
     */
    async list(options = {}) {
      const params = {};
      if (options.customFieldsGroupType !== undefined && options.customFieldsGroupType !== null) {
        params.customFieldsGroupType = validateGroupType(options.customFieldsGroupType);
      }
      return client.get('/customFields', params);
    },

    /**
     * Get a custom field by ID, with its dropdown options (availableValues)
     * @param {number} customFieldId - The custom field ID
     * @returns {Promise<Object>} Custom field object
     */
    async get(customFieldId) {
      const id = validatePositiveInt(customFieldId, 'customFieldId');
      return client.get(`/customFields/${id}`);
    },

    /**
     * Get a person's value for one Contacts custom field
     * @param {number|Object} person - VAN ID, { vanId }, or { personId, personIdType }
     * @param {number} customFieldId - The custom field ID
     * @returns {Promise<Object>} { customField, value }
     */
    async getPersonValue(person, customFieldId) {
      const path = personPath(person);
      const id = validatePositiveInt(customFieldId, 'customFieldId');
      return withNotFoundHint(client.get(`${path}/customFields/${id}`));
    },

    /**
     * Set a person's value for one Contacts custom field. Setting a parent dropdown may clear
     * child fields; use setPersonValues to set both together.
     * @param {number|Object} person - VAN ID, { vanId }, or { personId, personIdType }
     * @param {number} customFieldId - The custom field ID
     * @param {string|number|null} value - Option id for dropdown and boolean (0/1) fields, otherwise the literal value; null or "" clears it
     * @returns {Promise<Object>} The saved { customField, value }
     */
    async setPersonValue(person, customFieldId, value) {
      const path = personPath(person);
      const id = validatePositiveInt(customFieldId, 'customFieldId');
      const normalized = normalizeValue(value, 'value');
      if (normalized !== null && normalized.length > MAX_VALUE_LENGTH) {
        throw new VanValidationError(`value cannot exceed ${MAX_VALUE_LENGTH} characters`);
      }
      return withNotFoundHint(client.put(`${path}/customFields/${id}`, { value: normalized }));
    },

    /**
     * Set a person's values for several Contacts custom fields in one request, possibly across
     * groups. Unlisted fields are left alone; a parent and child dropdown can be set together.
     * @param {number|Object} person - VAN ID, { vanId }, or { personId, personIdType }
     * @param {string|Object[]} values - "12=3,14=hello" ("12=" clears) or [{ customFieldId, value }]
     * @returns {Promise<Object[]>} The saved [{ customField, value }]
     */
    async setPersonValues(person, values) {
      const path = personPath(person);
      return withNotFoundHint(client.patch(`${path}/customFields/batch`, parseBatchValues(values)));
    },
  };
};

export default create;
