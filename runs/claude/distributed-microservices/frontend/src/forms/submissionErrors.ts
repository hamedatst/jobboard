import { ApiError, SERVER_ERROR_MESSAGE } from '../api/httpClient';
import type { FieldErrors } from './fieldErrors';

export interface SubmissionErrors<Field extends string> {
  /** Message for the whole form (shown in an alert), if any. */
  formError: string | null;
  fieldErrors: FieldErrors<Field>;
}

/**
 * Turns a failed submission into user-facing messages.
 *
 * Fields rejected by the server get `fieldMessages[field]` (HTTP 422) or the error's own
 * message (e.g. HTTP 409 duplicate email); raw server validation text is never shown.
 */
export function submissionErrors<Field extends string>(
  error: unknown,
  fieldMessages: Record<Field, string>,
): SubmissionErrors<Field> {
  if (!(error instanceof ApiError)) {
    return { formError: SERVER_ERROR_MESSAGE, fieldErrors: {} };
  }
  const fieldErrors: FieldErrors<Field> = {};
  for (const field of error.invalidFields) {
    if (Object.hasOwn(fieldMessages, field)) {
      const known = field as Field;
      fieldErrors[known] = error.status === 422 ? fieldMessages[known] : error.message;
    }
  }
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return {
    formError: hasFieldErrors && error.status !== 422 ? null : error.message,
    fieldErrors,
  };
}
