import { describe, expect, it } from 'vitest';

import {
  INVALID_RESUME_URL_MESSAGE,
  toSubmission,
  validateApplication,
  type ApplicationFormValues,
} from './validation';

const LETTER = 'I would love to build accessible products with your team.';

function errorsOf(values: Partial<ApplicationFormValues>) {
  return validateApplication({ coverLetter: LETTER, resumeUrl: '', ...values });
}

describe('validateApplication', () => {
  it('accepts a cover letter without a résumé link', () => {
    expect(errorsOf({})).toEqual({ coverLetter: undefined, resumeUrl: undefined });
  });

  it.each([
    ['', 'Write a cover letter.'],
    ['   \n ', 'Write a cover letter.'],
    ['a'.repeat(19), 'Cover letter must be at least 20 characters.'],
    [`  ${'a'.repeat(19)}  `, 'Cover letter must be at least 20 characters.'],
    ['a'.repeat(1001), 'Cover letter must be at most 1,000 characters.'],
  ])('rejects the cover letter %j', (coverLetter, message) => {
    expect(errorsOf({ coverLetter }).coverLetter).toBe(message);
  });

  it('counts characters, not UTF-16 code units, and allows the limits', () => {
    expect(errorsOf({ coverLetter: 'a'.repeat(20) }).coverLetter).toBeUndefined();
    expect(errorsOf({ coverLetter: '😀'.repeat(1000) }).coverLetter).toBeUndefined();
  });

  it.each(['https://example.com/cv.pdf', '  http://cv.example.org  ', ''])(
    'accepts the résumé URL %j',
    (resumeUrl) => {
      expect(errorsOf({ resumeUrl }).resumeUrl).toBeUndefined();
    },
  );

  it.each(['example.com/cv', 'ftp://example.com/cv', 'javascript:alert(1)', 'https://a b.com'])(
    'rejects the résumé URL %j',
    (resumeUrl) => {
      expect(errorsOf({ resumeUrl }).resumeUrl).toBe(INVALID_RESUME_URL_MESSAGE);
    },
  );

  it('limits the résumé URL to 2,048 characters', () => {
    const base = 'https://example.com/';
    expect(
      errorsOf({ resumeUrl: base + 'a'.repeat(2048 - base.length) }).resumeUrl,
    ).toBeUndefined();
    expect(errorsOf({ resumeUrl: base + 'a'.repeat(2049 - base.length) }).resumeUrl).toBe(
      'Résumé URL must be at most 2,048 characters.',
    );
  });
});

describe('toSubmission', () => {
  it('trims the values and leaves out an empty résumé URL', () => {
    expect(toSubmission({ coverLetter: `  ${LETTER}\n`, resumeUrl: '   ' })).toEqual({
      coverLetter: LETTER,
      resumeUrl: null,
    });
    expect(toSubmission({ coverLetter: LETTER, resumeUrl: ' https://example.com/cv ' })).toEqual({
      coverLetter: LETTER,
      resumeUrl: 'https://example.com/cv',
    });
  });
});
