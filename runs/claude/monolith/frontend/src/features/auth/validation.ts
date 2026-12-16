import type { FieldErrors } from '../../hooks/useForm';
import type { UserRole } from '../../types/auth';

/*
 * Client-side checks that mirror the API's rules, so most mistakes are reported before a
 * request is sent. The API remains authoritative and validates every request itself.
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
const EMAIL_MAX_LENGTH = 254;
const EMAIL_LOCAL_PART_MAX_LENGTH = 64;

/** The browser rule for `<input type="email">` (WHATWG HTML), plus a dot in the domain. */
const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export interface LoginValues {
  email: string;
  password: string;
}

export interface RegistrationValues {
  email: string;
  password: string;
  role: UserRole | '';
}

export function isUserRole(value: string): value is UserRole {
  return value === 'Candidate' || value === 'Employer';
}

/** Counts characters the way the API does (Unicode code points, not UTF-16 units). */
function characterCount(value: string): number {
  return Array.from(value).length;
}

export function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (trimmed === '') {
    return 'Enter your email address.';
  }
  const localPart = trimmed.split('@')[0] ?? '';
  if (
    trimmed.length > EMAIL_MAX_LENGTH ||
    localPart.length > EMAIL_LOCAL_PART_MAX_LENGTH ||
    !EMAIL_PATTERN.test(trimmed)
  ) {
    return 'Enter a valid email address, such as name@example.com.';
  }
  return undefined;
}

export function validateNewPassword(password: string): string | undefined {
  if (password === '') {
    return 'Enter a password.';
  }
  const length = characterCount(password);
  if (length < PASSWORD_MIN_LENGTH) {
    return 'This password is too short.';
  }
  if (length > PASSWORD_MAX_LENGTH) {
    return `This password is too long (maximum ${String(PASSWORD_MAX_LENGTH)} characters).`;
  }
  return undefined;
}

function withoutUndefined<Field extends string>(
  errors: Record<Field, string | undefined>,
): FieldErrors<Field> {
  const result: FieldErrors<Field> = {};
  for (const [field, message] of Object.entries(errors) as [Field, string | undefined][]) {
    if (message !== undefined) {
      result[field] = message;
    }
  }
  return result;
}

export function validateLogin({ email, password }: LoginValues): FieldErrors<keyof LoginValues> {
  return withoutUndefined({
    email: validateEmail(email),
    password: password === '' ? 'Enter your password.' : undefined,
  });
}

export function validateRegistration({
  email,
  password,
  role,
}: RegistrationValues): FieldErrors<keyof RegistrationValues> {
  return withoutUndefined({
    email: validateEmail(email),
    password: validateNewPassword(password),
    role: isUserRole(role) ? undefined : 'Choose an account type.',
  });
}
