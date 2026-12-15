import type { FieldErrors } from '../../hooks/useForm';
import type { ApplicationInput } from '../../types/applications';
import { characterCount } from '../jobs/jobValidation';

export interface ApplicationFormValues {
  coverLetter: string;
  resumeUrl: string;
}

export const EMPTY_APPLICATION_FORM: ApplicationFormValues = { coverLetter: '', resumeUrl: '' };

/** SRS limits; surrounding spaces do not count (as in the API). */
export const COVER_LETTER_LENGTH = { min: 20, max: 1000 } as const;
export const RESUME_URL_MAX_LENGTH = 2048;

const numberFormat = new Intl.NumberFormat('en');

/** True for an absolute `http://` or `https://` address with a host and no spaces. */
export function isHttpUrl(value: string): boolean {
  if (/\s/.test(value) || !/^https?:\/\//i.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

export function validateApplication(
  values: ApplicationFormValues,
): FieldErrors<keyof ApplicationFormValues> {
  const errors: FieldErrors<keyof ApplicationFormValues> = {};
  const length = characterCount(values.coverLetter);
  if (length === 0) {
    errors.coverLetter = 'Enter a cover letter.';
  } else if (length < COVER_LETTER_LENGTH.min) {
    errors.coverLetter = `Your cover letter must be at least ${String(COVER_LETTER_LENGTH.min)} characters.`;
  } else if (length > COVER_LETTER_LENGTH.max) {
    errors.coverLetter = `Your cover letter must be at most ${numberFormat.format(COVER_LETTER_LENGTH.max)} characters.`;
  }
  const resumeUrl = values.resumeUrl.trim();
  if (resumeUrl !== '' && (resumeUrl.length > RESUME_URL_MAX_LENGTH || !isHttpUrl(resumeUrl))) {
    errors.resumeUrl =
      'Enter a full web address starting with https:// or http://, or leave it empty.';
  }
  return errors;
}

/** Trimmed API input from values that passed `validateApplication`; an empty URL is `null`. */
export function toApplicationInput(values: ApplicationFormValues): ApplicationInput {
  const resumeUrl = values.resumeUrl.trim();
  return { coverLetter: values.coverLetter.trim(), resumeUrl: resumeUrl === '' ? null : resumeUrl };
}
