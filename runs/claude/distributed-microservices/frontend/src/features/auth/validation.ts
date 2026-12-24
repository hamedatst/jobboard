import type { FieldErrors } from '../../forms/fieldErrors';
import type { Credentials, Role } from '../../types/auth';

// Mirrors the Identity service rules (services/identity/app/schemas/auth.py); the backend
// remains authoritative and re-validates every request.
export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** The WHATWG rule for `<input type="email">`, additionally requiring a dot in the domain. */
export const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export type LoginField = 'email' | 'password';
export type RegistrationField = 'email' | 'password' | 'role';

/** Registration form values; the role is unset until the user chooses one. */
export interface RegistrationDraft {
  email: string;
  password: string;
  role: Role | null;
}

export const MESSAGES = {
  emailRequired: 'Enter your email address.',
  emailInvalid: 'Enter a valid email address, like name@example.com.',
  passwordRequired: 'Enter your password.',
  passwordTooShort: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
  passwordTooLong: `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`,
  passwordLength: `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`,
  newPasswordRequired: 'Create a password.',
  roleRequired: 'Choose an account type.',
} as const;

/** Counts characters as the backend does (code points, not UTF-16 units). */
function characterCount(value: string): number {
  return Array.from(value).length;
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(trimmed);
}

/** Sign-in only checks presence: the server decides whether the credentials are correct. */
export function validateLogin({ email, password }: Credentials): FieldErrors<LoginField> {
  const errors: FieldErrors<LoginField> = {};
  if (!email.trim()) {
    errors.email = MESSAGES.emailRequired;
  }
  if (!password) {
    errors.password = MESSAGES.passwordRequired;
  }
  return errors;
}

export function validateRegistration({
  email,
  password,
  role,
}: RegistrationDraft): FieldErrors<RegistrationField> {
  const errors: FieldErrors<RegistrationField> = {};
  if (!email.trim()) {
    errors.email = MESSAGES.emailRequired;
  } else if (!isValidEmail(email)) {
    errors.email = MESSAGES.emailInvalid;
  }
  const length = characterCount(password);
  if (length === 0) {
    errors.password = MESSAGES.newPasswordRequired;
  } else if (length < PASSWORD_MIN_LENGTH) {
    errors.password = MESSAGES.passwordTooShort;
  } else if (length > PASSWORD_MAX_LENGTH) {
    errors.password = MESSAGES.passwordTooLong;
  }
  if (!role) {
    errors.role = MESSAGES.roleRequired;
  }
  return errors;
}
