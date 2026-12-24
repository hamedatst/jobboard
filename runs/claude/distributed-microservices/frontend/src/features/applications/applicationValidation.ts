import type { FieldErrors } from '../../forms/fieldErrors';
import type { ApplicationSubmission } from '../../types/applications';

// Mirrors the Applications service rules (services/applications/app/schemas/applications.py);
// the backend remains authoritative and re-validates every request.
export const COVER_LETTER_LIMITS = { min: 20, max: 1000 } as const;
export const RESUME_URL_MAX_LENGTH = 2048;

export type ApplicationField = keyof ApplicationSubmission;

/** Application form values; an empty résumé link means "no link". */
export interface ApplicationDraft {
  coverLetter: string;
  resumeUrl: string;
}

export const EMPTY_APPLICATION_DRAFT: ApplicationDraft = { coverLetter: '', resumeUrl: '' };

const numberFormat = new Intl.NumberFormat('en');

export const APPLICATION_MESSAGES = {
  coverLetterRequired: 'Write a cover letter.',
  coverLetterLength: `Use ${numberFormat.format(COVER_LETTER_LIMITS.min)} to ${numberFormat.format(COVER_LETTER_LIMITS.max)} characters for the cover letter.`,
  resumeUrlInvalid:
    'Enter a complete web address starting with https:// or http://, or leave the field empty.',
} as const;

/** Messages for fields the API rejects with HTTP 422. */
export const SERVER_APPLICATION_FIELD_MESSAGES: Record<ApplicationField, string> = {
  coverLetter: APPLICATION_MESSAGES.coverLetterLength,
  resumeUrl: APPLICATION_MESSAGES.resumeUrlInvalid,
};

/** Whether `value` is an absolute http(s) URL with a host, as the API requires. */
export function isHttpUrl(value: string): boolean {
  // Whitespace and invisible (control, format, unassigned) characters are refused, like the API.
  if (!/^https?:\/\//i.test(value) || /[\s\p{C}]/u.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.host !== '';
  } catch {
    return false;
  }
}

export function validateApplication(draft: ApplicationDraft): FieldErrors<ApplicationField> {
  const errors: FieldErrors<ApplicationField> = {};
  // Characters are counted as the backend counts them (code points of the trimmed text).
  const coverLetterLength = Array.from(draft.coverLetter.trim()).length;
  if (coverLetterLength === 0) {
    errors.coverLetter = APPLICATION_MESSAGES.coverLetterRequired;
  } else if (
    coverLetterLength < COVER_LETTER_LIMITS.min ||
    coverLetterLength > COVER_LETTER_LIMITS.max
  ) {
    errors.coverLetter = APPLICATION_MESSAGES.coverLetterLength;
  }
  const resumeUrl = draft.resumeUrl.trim();
  if (resumeUrl && (resumeUrl.length > RESUME_URL_MAX_LENGTH || !isHttpUrl(resumeUrl))) {
    errors.resumeUrl = APPLICATION_MESSAGES.resumeUrlInvalid;
  }
  return errors;
}

/** The trimmed submission of a valid draft. */
export function submissionFromDraft(draft: ApplicationDraft): ApplicationSubmission {
  const resumeUrl = draft.resumeUrl.trim();
  return { coverLetter: draft.coverLetter.trim(), resumeUrl: resumeUrl || null };
}
