import { ApiError } from '../../api/client';
import type { FieldErrors, FormMessage, SubmitFailure } from '../../hooks/useForm';
import { describeRequestFailure } from '../jobs/jobErrors';
import type { ApplicationFormValues } from './applicationValidation';

/** API field names (from 422 responses) mapped to form fields and messages. */
const REJECTED_FIELDS: Record<string, [keyof ApplicationFormValues, string]> = {
  cover_letter: ['coverLetter', 'Enter a cover letter of 20 to 1,000 characters.'],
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
  if (error instanceof ApiError && error.status === 422) {
    const fieldErrors: FieldErrors<keyof ApplicationFormValues> = {};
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
  if (error instanceof ApiError && error.status === 403) {
    return { formError: ONLY_CANDIDATES };
  }
  return { formError: describeRequestFailure(error) };
}

/** A message for a failed status change. */
export function describeStatusChangeFailure(error: unknown): FormMessage {
  if (error instanceof ApiError && error.status === 403) {
    return {
      title: 'You cannot change this application',
      description:
        'Only the employer who posted the job can change the status of its applications.',
    };
  }
  if (error instanceof ApiError && error.status === 404) {
    return {
      title: 'This application no longer exists',
      description: 'Reload the page to see the current applications.',
    };
  }
  return describeRequestFailure(error);
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}
