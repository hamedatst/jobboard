import { ApiError, NetworkError } from '../api/client';
import type { FieldErrors, FormMessage } from '../hooks/useForm';

/*
 * Turns API and network failures into messages people can act on. Technical details (status
 * codes, server messages) are never shown. Features add their own wording for the cases that
 * depend on context, such as a 403 on a job versus on an application.
 */

export const UNREACHABLE: FormMessage = {
  title: 'We could not reach JobBoard',
  description: 'Check your internet connection and try again.',
};

export const SERVER_PROBLEM: FormMessage = {
  title: 'Something went wrong on our side',
  description: 'Please try again in a moment.',
};

export const INVALID_DETAILS: FormMessage = {
  title: 'Some details are not valid',
  description: 'Correct the highlighted fields and try again.',
};

const NOT_ALLOWED: FormMessage = {
  title: 'You do not have access to this',
  description: 'Your account cannot view or change this content.',
};

const NOT_FOUND: FormMessage = {
  title: 'This content no longer exists',
  description: 'It may have been removed. Reload the page to see the current information.',
};

function hasStatus(error: unknown, status: number): error is ApiError {
  return error instanceof ApiError && error.status === status;
}

export function isUnauthenticated(error: unknown): boolean {
  return hasStatus(error, 401);
}

export function isForbidden(error: unknown): boolean {
  return hasStatus(error, 403);
}

export function isNotFound(error: unknown): boolean {
  return hasStatus(error, 404);
}

export function isConflict(error: unknown): boolean {
  return hasStatus(error, 409);
}

export function isValidationError(error: unknown): error is ApiError {
  return hasStatus(error, 422);
}

/** Context-specific wording for refused (403) and missing (404) resources. */
export interface FailureWording {
  forbidden?: FormMessage;
  notFound?: FormMessage;
}

/** A message for a failed request that is not about specific form fields. */
export function describeRequestFailure(error: unknown, wording: FailureWording = {}): FormMessage {
  if (error instanceof NetworkError) {
    return UNREACHABLE;
  }
  if (isForbidden(error)) {
    return wording.forbidden ?? NOT_ALLOWED;
  }
  if (isNotFound(error)) {
    return wording.notFound ?? NOT_FOUND;
  }
  return SERVER_PROBLEM;
}

/**
 * Field messages for the fields a 422 response names. `messages` maps API field names (e.g.
 * `company_name`) to the form field and the message to show; unknown names are ignored.
 */
export function rejectedFieldErrors<Field extends string>(
  error: ApiError,
  messages: Partial<Record<string, readonly [Field, string]>>,
): FieldErrors<Field> {
  const errors: FieldErrors<Field> = {};
  for (const name of error.invalidFields) {
    const mapping = messages[name];
    if (mapping) {
      errors[mapping[0]] = mapping[1];
    }
  }
  return errors;
}
