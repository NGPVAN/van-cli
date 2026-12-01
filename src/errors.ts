import type { VanApiErrorDetails } from './types';

export class VanApiError extends Error {
  status: number;
  data: unknown;
  details: VanApiErrorDetails | unknown;

  constructor(status: number, data: unknown, message?: string) {
    const reason = describeVanErrors(data);
    super(message ?? (reason ? `VAN API Error: ${status}: ${reason}` : `VAN API Error: ${status}`));
    this.name = 'VanApiError';
    this.status = status;
    this.data = data;
    this.details = (data as { errors?: VanApiErrorDetails })?.errors ?? data;
  }
}

// VAN's error body is { errors: [{ code, text, properties?, hint?, referenceCode? }] } (Web.Api ErrorDto).
// Joins each error's text, with the properties it names, so callers see why VAN refused the request
// (e.g. a bad option id) rather than only the status. Returns undefined for any other body.
export function describeVanErrors(data: unknown): string | undefined {
  const errors = (data as { errors?: unknown })?.errors;
  if (!Array.isArray(errors)) return undefined;
  const parts = errors.map((item) => {
    const { text, code, properties } = (item ?? {}) as { text?: unknown; code?: unknown; properties?: unknown };
    const message = typeof text === 'string' && text.trim() !== '' ? text.trim()
      : typeof code === 'string' && code.trim() !== '' ? code.trim() : '';
    if (!message) return '';
    const names = Array.isArray(properties) ? properties.filter(p => typeof p === 'string' && p !== '') : [];
    return names.length > 0 ? `${message} (${names.join(', ')})` : message;
  }).filter(part => part !== '');
  return parts.length > 0 ? parts.join('; ') : undefined;
}

// Thrown by SDK methods when caller input fails client-side validation, before any request is sent.
export class VanValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
