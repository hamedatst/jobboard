import { describe, expect, it } from 'vitest';

import { validateLogin, validateRegistration, type RegistrationValues } from './validation';

const VALID_REGISTRATION: RegistrationValues = {
  email: 'ada@example.com',
  password: 'eight-ch',
  role: 'Candidate',
};

describe('validateRegistration', () => {
  it('accepts a valid email address, an 8-character password and a role', () => {
    expect(validateRegistration(VALID_REGISTRATION)).toEqual({});
  });

  it('accepts surrounding spaces in the email address (the server trims them)', () => {
    expect(
      validateRegistration({ ...VALID_REGISTRATION, email: '  ada@example.com ' }).email,
    ).toBeUndefined();
  });

  it.each([
    ['', 'Enter your email address.'],
    ['   ', 'Enter your email address.'],
    ['ada', 'Enter a valid email address, for example name@example.com.'],
    ['ada@example', 'Enter a valid email address, for example name@example.com.'],
    ['ada smith@example.com', 'Enter a valid email address, for example name@example.com.'],
    [
      `${'a'.repeat(250)}@example.com`,
      'Enter a valid email address, for example name@example.com.',
    ],
  ])('rejects the email address %j', (email, message) => {
    expect(validateRegistration({ ...VALID_REGISTRATION, email }).email).toBe(message);
  });

  it.each([
    ['', 'Enter a password.'],
    ['seven-c', 'Password must contain at least 8 characters.'],
    ['x'.repeat(129), 'Password must contain at most 128 characters.'],
  ])('rejects the password %j', (password, message) => {
    expect(validateRegistration({ ...VALID_REGISTRATION, password }).password).toBe(message);
  });

  it('counts characters, not UTF-16 code units, like the server', () => {
    // Seven emoji are 14 UTF-16 code units but only 7 characters.
    expect(validateRegistration({ ...VALID_REGISTRATION, password: '🔒'.repeat(7) }).password).toBe(
      'Password must contain at least 8 characters.',
    );
    expect(
      validateRegistration({ ...VALID_REGISTRATION, password: '🔒'.repeat(8) }).password,
    ).toBeUndefined();
  });

  it('requires an account type', () => {
    expect(validateRegistration({ ...VALID_REGISTRATION, role: null }).role).toBe(
      'Choose an account type.',
    );
  });
});

describe('validateLogin', () => {
  it('only requires both fields; the server checks the credentials', () => {
    expect(validateLogin({ email: 'not-an-email', password: 'x' })).toEqual({});
    expect(validateLogin({ email: ' ', password: '' })).toEqual({
      email: 'Enter your email address.',
      password: 'Enter your password.',
    });
  });
});
