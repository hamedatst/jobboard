import type { ApplicationSubmission } from '../types/application';
import type { FormErrors } from '../types/forms';
import { formatNumber } from '../utils/format';
import { countCharacters } from '../utils/text';
import { isHttpUrl } from '../utils/url';

/**
 * Client-side checks of the application form, mirroring the backend rules
 * (SRS "Application submission" and "Application resources"). They give
 * immediate feedback; the backend remains authoritative and its validation
 * errors are shown on the same fields.
 */

export interface ApplicationFormValues {
  coverLetter: string;
  /** Optional; empty means "no résumé link". */
  resumeUrl: string;
}

export const COVER_LETTER_LENGTH = { min: 20, max: 1000 } as const;
export const RESUME_URL_MAX_LENGTH = 2048;

export const EMPTY_APPLICATION_FORM: ApplicationFormValues = { coverLetter: '', resumeUrl: '' };

export const COVER_LETTER_HINT = `Tell the employer why you are a good fit. Between ${formatNumber(COVER_LETTER_LENGTH.min)} and ${formatNumber(COVER_LETTER_LENGTH.max)} characters.`;
export const RESUME_URL_HINT =
  'A link to your résumé or portfolio, starting with http:// or https://. File uploads are not supported.';
export const INVALID_RESUME_URL_MESSAGE =
  'Enter a valid web address starting with http:// or https://, or leave this field empty.';

function checkCoverLetter(value: string): string | undefined {
  const length = countCharacters(value.trim());
  if (length === 0) {
    return 'Write a cover letter.';
  }
  if (length < COVER_LETTER_LENGTH.min) {
    return `Cover letter must be at least ${formatNumber(COVER_LETTER_LENGTH.min)} characters.`;
  }
  if (length > COVER_LETTER_LENGTH.max) {
    return `Cover letter must be at most ${formatNumber(COVER_LETTER_LENGTH.max)} characters.`;
  }
  return undefined;
}

function checkResumeUrl(value: string): string | undefined {
  const url = value.trim();
  if (url === '') {
    return undefined;
  }
  if (countCharacters(url) > RESUME_URL_MAX_LENGTH) {
    return `Résumé URL must be at most ${formatNumber(RESUME_URL_MAX_LENGTH)} characters.`;
  }
  return isHttpUrl(url) ? undefined : INVALID_RESUME_URL_MESSAGE;
}

export function validateApplication(
  values: ApplicationFormValues,
): FormErrors<keyof ApplicationFormValues> {
  return {
    coverLetter: checkCoverLetter(values.coverLetter),
    resumeUrl: checkResumeUrl(values.resumeUrl),
  };
}

/** The submission of a validated form: trimmed, with an empty résumé URL left out. */
export function toSubmission(values: ApplicationFormValues): ApplicationSubmission {
  const resumeUrl = values.resumeUrl.trim();
  return { coverLetter: values.coverLetter.trim(), resumeUrl: resumeUrl === '' ? null : resumeUrl };
}
