import type { FormMessage, SubmitFailure } from '../../hooks/useForm';
import {
  describeRequestFailure,
  INVALID_DETAILS,
  isForbidden,
  isValidationError,
  rejectedFieldErrors,
} from '../../lib/requestErrors';
import { formatNumber } from '../../lib/format';
import { COVER_LETTER_LENGTH, type ApplicationFormValues } from './applicationValidation';

/** API field names (from 422 responses) mapped to form fields and messages. */
const REJECTED_FIELDS: Partial<Record<string, readonly [keyof ApplicationFormValues, string]>> = {
  cover_letter: [
    'coverLetter',
    `Enter a cover letter of ${String(COVER_LETTER_LENGTH.min)} to ${formatNumber(COVER_LETTER_LENGTH.max)} characters.`,
  ],
  resume_url: [
    'resumeUrl',
    'Enter a full web address starting with https:// or http://, or leave it empty.',
  ],
};

const ONLY_CANDIDATES: FormMessage = {
  title: 'Only candidates can apply',
  description: 'Log in with a candidate account to apply for jobs.',
};

/** Messages for a failed submission other than 401 (session end) and 409 (handled apart). */
export function describeApplicationFailure(
  error: unknown,
): SubmitFailure<keyof ApplicationFormValues> {
  if (isValidationError(error)) {
    return {
      formError: INVALID_DETAILS,
      fieldErrors: rejectedFieldErrors(error, REJECTED_FIELDS),
    };
  }
  if (isForbidden(error)) {
    return { formError: ONLY_CANDIDATES };
  }
  return { formError: describeRequestFailure(error) };
}

/** A message for a failed status change. */
export function describeStatusChangeFailure(error: unknown): FormMessage {
  return describeRequestFailure(error, {
    forbidden: {
      title: 'You cannot change this application',
      description:
        'Only the employer who posted the job can change the status of its applications.',
    },
    notFound: {
      title: 'This application no longer exists',
      description: 'Reload the page to see the current applications.',
    },
  });
}
