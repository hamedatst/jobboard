import { describe, expect, it } from 'vitest';
import {
  validateEmail,
  validateLogin,
  validateNewPassword,
  validateRegistration,
} from './validation';

describe('validateEmail', () => {
  it.each([
    'name@example.com',
    'first.last+tag@sub.example.co.uk',
    '  padded@example.com  ',
    "o'brien@example.ie",
  ])('accepts %s', (email) => {
    expect(validateEmail(email)).toBeUndefined();
  });

  it('asks for an address when empty', () => {
    expect(validateEmail('   ')).toBe('Enter your email address.');
  });

  it.each([
    'not-an-email',
    'name@localhost',
    'name@example.',
    '@example.com',
    'first last@example.com',
    'name@@example.com',
    `${'a'.repeat(65)}@example.com`,
    `name@${'a'.repeat(250)}.com`,
  ])('rejects %s', (email) => {
    expect(validateEmail(email)).toBe('Enter a valid email address, such as name@example.com.');
  });
});

describe('validateNewPassword', () => {
  it.each(['12345678', 'pässwörd', '🔑'.repeat(8), 'x'.repeat(128)])(
    'accepts a password of 8 to 128 characters: %s',
    (password) => {
      expect(validateNewPassword(password)).toBeUndefined();
    },
  );

  it('asks for a password when empty', () => {
    expect(validateNewPassword('')).toBe('Enter a password.');
  });

  it.each(['1234567', '🔑'.repeat(7)])(
    'rejects a password shorter than 8 characters: %s',
    (password) => {
      expect(validateNewPassword(password)).toBe('This password is too short.');
    },
  );

  it('rejects a password longer than 128 characters', () => {
    expect(validateNewPassword('x'.repeat(129))).toBe(
      'This password is too long (maximum 128 characters).',
    );
  });
});

describe('form validation', () => {
  it('requires every registration field', () => {
    expect(validateRegistration({ email: '', password: '', role: '' })).toEqual({
      email: 'Enter your email address.',
      password: 'Enter a password.',
      role: 'Choose an account type.',
    });
  });

  it('accepts a complete registration', () => {
    expect(
      validateRegistration({ email: 'a@example.com', password: '12345678', role: 'Employer' }),
    ).toEqual({});
  });

  it('only checks that a login password is present', () => {
    expect(validateLogin({ email: 'a@example.com', password: 'short' })).toEqual({});
    expect(validateLogin({ email: 'a@example.com', password: '' })).toEqual({
      password: 'Enter your password.',
    });
  });
});
