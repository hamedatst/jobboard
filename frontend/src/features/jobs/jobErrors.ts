import { ApiError, NetworkError } from '../../api/client';
import type { FieldErrors, FormMessage, SubmitFailure } from '../../hooks/useForm';
import type { JobFormValues } from './jobValidation';

/*
 * Messages for failed job requests. Technical details (status codes, server text) are never
 * shown. HTTP 401 is handled by ending the session instead (see `useSessionGuard`).
 */

export const UNREACHABLE: FormMessage = {
  title: 'We could not reach JobBoard',
  description: 'Check your internet connection and try again.',
};

export const SERVER_PROBLEM: FormMessage = {
  title: 'Something went wrong on our side',
  description: 'Please try again in a moment.',
};

const NOT_ALLOWED: FormMessage = {
  title: 'You cannot change this job',
  description: 'Only the employer who posted a job can edit or close it.',
};

const JOB_MISSING: FormMessage = {
  title: 'This job no longer exists',
  description: 'Return to your jobs to see the current list.',
};

/** API field names (from 422 responses) mapped to form fields and messages. */
const REJECTED_FIELDS: Record<string, [keyof JobFormValues, string]> = {
  title: ['title', 'Enter a job title of 3 to 120 characters.'],
  company_name: ['companyName', 'Enter a company name of 2 to 100 characters.'],
  location: ['location', 'Enter a location of 2 to 100 characters.'],
  description: ['description', 'Enter a description of 30 to 5,000 characters.'],
  work_mode: ['workMode', 'Choose a work mode.'],
  employment_type: ['employmentType', 'Choose an employment type.'],
};

/** A message for a failed request that is not about a specific form. */
export function describeRequestFailure(error: unknown): FormMessage {
  if (error instanceof NetworkError) {
    return UNREACHABLE;
  }
  if (error instanceof ApiError && error.status === 403) {
    return NOT_ALLOWED;
  }
  if (error instanceof ApiError && error.status === 404) {
    return JOB_MISSING;
  }
  return SERVER_PROBLEM;
}

export function describeJobSaveFailure(error: unknown): SubmitFailure<keyof JobFormValues> {
  if (error instanceof ApiError && error.status === 422) {
    const fieldErrors: FieldErrors<keyof JobFormValues> = {};
    for (const name of error.invalidFields) {
      const mapping = REJECTED_FIELDS[name];
      if (mapping) {
        fieldErrors[mapping[0]] = mapping[1];
      }
    }
    return {
      formError: {
        title: 'Some details are not valid',
        description: 'Correct the highlighted fields and try again.',
      },
      fieldErrors,
    };
  }
  return { formError: describeRequestFailure(error) };
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
