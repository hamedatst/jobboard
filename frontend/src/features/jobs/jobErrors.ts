import type { FormMessage, SubmitFailure } from '../../hooks/useForm';
import {
  describeRequestFailure,
  INVALID_DETAILS,
  isValidationError,
  rejectedFieldErrors,
  type FailureWording,
} from '../../lib/requestErrors';
import { formatNumber } from '../../lib/format';
import { JOB_TEXT_RULES, type JobFormValues } from './jobValidation';

/*
 * Messages for failed job requests. HTTP 401 is handled by ending the session instead (see
 * `useSessionData` and the forms).
 */

const JOB_WORDING: FailureWording = {
  forbidden: {
    title: 'You cannot change this job',
    description: 'Only the employer who posted a job can edit or close it.',
  },
  notFound: {
    title: 'This job no longer exists',
    description: 'Return to your jobs to see the current list.',
  },
};

function lengthMessage(noun: string, field: keyof typeof JOB_TEXT_RULES): string {
  const { min, max } = JOB_TEXT_RULES[field];
  return `Enter ${noun} of ${formatNumber(min)} to ${formatNumber(max)} characters.`;
}

/** API field names (from 422 responses) mapped to form fields and messages. */
const REJECTED_FIELDS: Partial<Record<string, readonly [keyof JobFormValues, string]>> = {
  title: ['title', lengthMessage('a job title', 'title')],
  company_name: ['companyName', lengthMessage('a company name', 'companyName')],
  location: ['location', lengthMessage('a location', 'location')],
  description: ['description', lengthMessage('a description', 'description')],
  work_mode: ['workMode', 'Choose a work mode.'],
  employment_type: ['employmentType', 'Choose an employment type.'],
};

/** A message for a failed request about one of the employer's jobs. */
export function describeJobRequestFailure(error: unknown): FormMessage {
  return describeRequestFailure(error, JOB_WORDING);
}

export function describeJobSaveFailure(error: unknown): SubmitFailure<keyof JobFormValues> {
  if (isValidationError(error)) {
    return {
      formError: INVALID_DETAILS,
      fieldErrors: rejectedFieldErrors(error, REJECTED_FIELDS),
    };
  }
  return { formError: describeJobRequestFailure(error) };
}
