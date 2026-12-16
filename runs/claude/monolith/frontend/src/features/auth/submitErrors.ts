import { NetworkError } from '../../api/client';
import type { SubmitFailure } from '../../hooks/useForm';
import {
  INVALID_DETAILS,
  isConflict,
  isUnauthenticated,
  isValidationError,
  rejectedFieldErrors,
  SERVER_PROBLEM,
  UNREACHABLE,
} from '../../lib/requestErrors';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type LoginValues,
  type RegistrationValues,
} from './validation';

type FieldMessages<Field extends string> = Partial<Record<string, readonly [Field, string]>>;

const EMAIL_MESSAGE = 'Enter a valid email address, such as name@example.com.';

/** Field messages for fields the API rejected although they passed the client-side checks. */
const REGISTRATION_FIELDS: FieldMessages<keyof RegistrationValues> = {
  email: ['email', EMAIL_MESSAGE],
  password: [
    'password',
    `Enter a password of ${String(PASSWORD_MIN_LENGTH)} to ${String(PASSWORD_MAX_LENGTH)} characters.`,
  ],
  role: ['role', 'Choose an account type.'],
};

const LOGIN_FIELDS: FieldMessages<keyof LoginValues> = {
  email: ['email', EMAIL_MESSAGE],
  password: ['password', 'Enter your password.'],
};

function describeCommonFailure<Field extends string>(
  error: unknown,
  fieldMessages: FieldMessages<Field>,
): SubmitFailure<Field> {
  if (error instanceof NetworkError) {
    return { formError: UNREACHABLE };
  }
  if (isValidationError(error)) {
    return { formError: INVALID_DETAILS, fieldErrors: rejectedFieldErrors(error, fieldMessages) };
  }
  return { formError: SERVER_PROBLEM };
}

export function describeLoginFailure(error: unknown): SubmitFailure<keyof LoginValues> {
  if (isUnauthenticated(error)) {
    return {
      formError: {
        title: 'Incorrect email address or password',
        description: 'Check your details and try again. Passwords are case-sensitive.',
      },
    };
  }
  return describeCommonFailure(error, LOGIN_FIELDS);
}

export function describeRegistrationFailure(
  error: unknown,
): SubmitFailure<keyof RegistrationValues> {
  if (isConflict(error)) {
    return {
      fieldErrors: {
        email: 'An account with this email address already exists. Log in or use another address.',
      },
    };
  }
  return describeCommonFailure(error, REGISTRATION_FIELDS);
}
