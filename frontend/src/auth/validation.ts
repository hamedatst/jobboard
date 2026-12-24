import type { FormErrors } from '../types/forms';
import type { Role } from '../types/user';

/**
 * Client-side checks that mirror the backend rules, for immediate feedback.
 * The backend remains authoritative and validates every request again.
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const EMAIL_MAX_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface LoginValues {
  email: string;
  password: string;
}

export interface RegistrationValues extends LoginValues {
  role: Role | null;
}

/**
 * Length in Unicode code points, as counted by the backend (not UTF-16 units
 * as `String.length`, nor grapheme clusters).
 */
function characterCount(value: string): number {
  return Array.from(value).length;
}

function validateEmail(email: string): string | undefined {
  const value = email.trim();
  if (!value) {
    return 'Enter your email address.';
  }
  if (value.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(value)) {
    return 'Enter a valid email address, for example name@example.com.';
  }
  return undefined;
}

function validateNewPassword(password: string): string | undefined {
  const length = characterCount(password);
  if (length === 0) {
    return 'Enter a password.';
  }
  if (length < PASSWORD_MIN_LENGTH) {
    return `Password must contain at least ${String(PASSWORD_MIN_LENGTH)} characters.`;
  }
  if (length > PASSWORD_MAX_LENGTH) {
    return `Password must contain at most ${String(PASSWORD_MAX_LENGTH)} characters.`;
  }
  return undefined;
}

/** Login only requires both fields; the server decides whether they match. */
export function validateLogin({ email, password }: LoginValues): FormErrors<keyof LoginValues> {
  return {
    email: email.trim() ? undefined : 'Enter your email address.',
    password: password ? undefined : 'Enter your password.',
  };
}

export function validateRegistration({
  email,
  password,
  role,
}: RegistrationValues): FormErrors<keyof RegistrationValues> {
  return {
    email: validateEmail(email),
    password: validateNewPassword(password),
    role: role ? undefined : 'Choose an account type.',
  };
}
