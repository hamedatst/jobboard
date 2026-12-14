export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN_LENGTH = 8;

export const JOB_FIELD_LIMITS = {
  titleMin: 3,
  titleMax: 120,
  companyMin: 2,
  companyMax: 100,
  locationMin: 2,
  locationMax: 100,
  descriptionMin: 30,
  descriptionMax: 5000,
} as const;

export const APPLICATION_FIELD_LIMITS = {
  coverLetterMin: 20,
  coverLetterMax: 1000,
} as const;

export interface JobFieldValues {
  title: string;
  companyName: string;
  location: string;
  description: string;
}

export interface JobFieldErrors {
  title?: string;
  companyName?: string;
  location?: string;
  description?: string;
}

export interface ApplicationFieldValues {
  coverLetter: string;
  resumeUrl: string;
}

export interface ApplicationFieldErrors {
  coverLetter?: string;
  resumeUrl?: string;
}

export function validateEmail(rawEmail: string): string | null {
  const trimmed = rawEmail.trim();
  if (!trimmed) {
    return "Email address is required.";
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validateRegistrationPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return "Password must be at least 8 characters.";
  }
  if (password.trim().length === 0) {
    return "Password cannot be blank.";
  }
  return null;
}

export function validateLoginPassword(password: string): string | null {
  if (!password) {
    return "Password is required.";
  }
  return null;
}

export function isValidHttpUrl(rawUrl: string): boolean {
  if (/\s/.test(rawUrl)) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateJobFields(values: JobFieldValues): JobFieldErrors {
  const errors: JobFieldErrors = {};
  const trimmedTitle = values.title.trim();
  const trimmedCompany = values.companyName.trim();
  const trimmedLocation = values.location.trim();
  const trimmedDescription = values.description.trim();

  if (
    trimmedTitle.length < JOB_FIELD_LIMITS.titleMin ||
    trimmedTitle.length > JOB_FIELD_LIMITS.titleMax
  ) {
    errors.title = "Title must be between 3 and 120 characters.";
  }
  if (
    trimmedCompany.length < JOB_FIELD_LIMITS.companyMin ||
    trimmedCompany.length > JOB_FIELD_LIMITS.companyMax
  ) {
    errors.companyName = "Company name must be between 2 and 100 characters.";
  }
  if (
    trimmedLocation.length < JOB_FIELD_LIMITS.locationMin ||
    trimmedLocation.length > JOB_FIELD_LIMITS.locationMax
  ) {
    errors.location = "Location must be between 2 and 100 characters.";
  }
  if (
    trimmedDescription.length < JOB_FIELD_LIMITS.descriptionMin ||
    trimmedDescription.length > JOB_FIELD_LIMITS.descriptionMax
  ) {
    errors.description = "Description must be between 30 and 5,000 characters.";
  }

  return errors;
}

export function validateApplicationFields(values: ApplicationFieldValues): ApplicationFieldErrors {
  const errors: ApplicationFieldErrors = {};
  const trimmedLetter = values.coverLetter.trim();
  const trimmedResume = values.resumeUrl.trim();

  if (
    trimmedLetter.length < APPLICATION_FIELD_LIMITS.coverLetterMin ||
    trimmedLetter.length > APPLICATION_FIELD_LIMITS.coverLetterMax
  ) {
    errors.coverLetter = "Cover letter must be between 20 and 1,000 characters.";
  }

  if (trimmedResume.length > 0 && !isValidHttpUrl(trimmedResume)) {
    errors.resumeUrl = "Résumé URL must be a valid HTTP or HTTPS URL.";
  }

  return errors;
}

/**
 * Moves focus to the first invalid form field so keyboard and screen-reader
 * users land directly on the control needing attention.
 */
export function focusFirstField(fieldIds: readonly string[]): void {
  for (const fieldId of fieldIds) {
    const element = document.getElementById(fieldId);
    if (element && typeof element.focus === "function") {
      element.focus();
      return;
    }
  }
}
