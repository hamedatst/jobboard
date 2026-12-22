import { describe, expect, it } from 'vitest';

import { MESSAGES, isValidEmail, validateLogin, validateRegistration } from './validation';

const VALID = { email: 'ada@example.com', password: 'eight888', role: 'Candidate' as const };

describe('isValidEmail', () => {
  it.each(['ada@example.com', 'first.last+tag@sub.example.co.uk', ' ada@example.test '])(
    'accepts %s',
    (email) => {
      expect(isValidEmail(email)).toBe(true);
    },
  );

  it.each(['', 'ada', 'ada@', '@example.com', 'ada@localhost', 'a b@example.com', 'ada@-x.com'])(
    'rejects %j',
    (email) => {
      expect(isValidEmail(email)).toBe(false);
    },
  );

  it('rejects addresses longer than 254 characters', () => {
    expect(isValidEmail(`${'a'.repeat(243)}@example.com`)).toBe(false);
  });
});

describe('validateRegistration', () => {
  it('accepts valid input, including an 8-character password', () => {
    expect(validateRegistration(VALID)).toEqual({});
  });

  it('reports every problem at once', () => {
    expect(validateRegistration({ email: '', password: '', role: null })).toEqual({
      email: MESSAGES.emailRequired,
      password: MESSAGES.newPasswordRequired,
      role: MESSAGES.roleRequired,
    });
  });

  it.each([
    ['not-an-email', 'email', MESSAGES.emailInvalid],
    ['ada@example.com', 'password', MESSAGES.passwordTooShort],
  ] as const)('explains invalid %s', (email, field, message) => {
    const errors = validateRegistration({ ...VALID, email, password: 'seven77' });

    expect(errors[field]).toBe(message);
  });

  it('limits passwords to 128 characters', () => {
    expect(validateRegistration({ ...VALID, password: 'x'.repeat(129) }).password).toBe(
      MESSAGES.passwordTooLong,
    );
  });

  it('counts characters like the server does', () => {
    // Four emoji are 8 UTF-16 units but only 4 characters.
    expect(validateRegistration({ ...VALID, password: '😀😀😀😀' }).password).toBe(
      MESSAGES.passwordTooShort,
    );
  });
});

describe('validateLogin', () => {
  it('only requires both fields', () => {
    expect(validateLogin({ email: 'anything', password: 'x' })).toEqual({});
    expect(validateLogin({ email: '  ', password: '' })).toEqual({
      email: MESSAGES.emailRequired,
      password: MESSAGES.passwordRequired,
    });
  });
});
