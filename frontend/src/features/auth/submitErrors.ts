import { ApiError, NetworkError } from '../../api/client';
import type { FieldErrors, FormMessage, SubmitFailure } from '../../hooks/useForm';
import type { LoginValues, RegistrationValues } from './validation';

/*
 * Turns API and network failures into messages people can act on. Technical details (status
 * codes, server messages) are never shown.
 */

const UNREACHABLE: FormMessage = {
  title: 'We could not reach JobBoard',
  description: 'Check your internet connection and try again.',
};

const SERVER_PROBLEM: FormMessage = {
  title: 'Something went wrong on our side',
  description: 'Please try again in a moment.',
};

const INVALID_DETAILS: FormMessage = {
  title: 'Some details are not valid',
  description: 'Correct the highlighted fields and try again.',
};

/** Field messages for fields the API rejected although they passed the client-side checks. */
const REJECTED_FIELD_MESSAGES: Record<keyof RegistrationValues, string> = {
  email: 'Enter a valid email address, such as name@example.com.',
  password: 'Enter a password of 8 to 128 characters.',
  role: 'Choose an account type.',
};

function rejectedFields<Field extends string>(
  error: ApiError,
  messages: Record<Field, string>,
): FieldErrors<Field> {
  const errors: FieldErrors<Field> = {};
  for (const field of error.invalidFields) {
    if (field in messages) {
      errors[field as Field] = messages[field as Field];
    }
  }
  return errors;
}

function describeCommonFailure<Field extends string>(
  error: unknown,
  fieldMessages: Record<Field, string>,
): SubmitFailure<Field> {
  if (error instanceof NetworkError) {
    return { formError: UNREACHABLE };
  }
  if (error instanceof ApiError && error.status === 422) {
    return { formError: INVALID_DETAILS, fieldErrors: rejectedFields(error, fieldMessages) };
  }
  return { formError: SERVER_PROBLEM };
}

export function describeLoginFailure(error: unknown): SubmitFailure<keyof LoginValues> {
  if (error instanceof ApiError && error.status === 401) {
    return {
      formError: {
        title: 'Incorrect email address or password',
        description: 'Check your details and try again. Passwords are case-sensitive.',
      },
    };
  }
  return describeCommonFailure(error, {
    email: REJECTED_FIELD_MESSAGES.email,
    password: 'Enter your password.',
  });
}

export function describeRegistrationFailure(
  error: unknown,
): SubmitFailure<keyof RegistrationValues> {
  if (error instanceof ApiError && error.status === 409) {
    return {
      fieldErrors: {
        email: 'An account with this email address already exists. Log in or use another address.',
      },
    };
  }
  return describeCommonFailure(error, REJECTED_FIELD_MESSAGES);
}
