import { describe, expect, it } from 'vitest';

import {
  APPLICATION_MESSAGES,
  isHttpUrl,
  submissionFromDraft,
  validateApplication,
} from './applicationValidation';

const LETTER = 'I would love to join your team.';

describe('validateApplication', () => {
  it('accepts a cover letter alone', () => {
    expect(validateApplication({ coverLetter: LETTER, resumeUrl: '' })).toEqual({});
  });

  it.each([
    ['', APPLICATION_MESSAGES.coverLetterRequired],
    ['   \n ', APPLICATION_MESSAGES.coverLetterRequired],
    ['x'.repeat(19), APPLICATION_MESSAGES.coverLetterLength],
    [`  ${'x'.repeat(19)}  `, APPLICATION_MESSAGES.coverLetterLength],
    ['x'.repeat(1001), APPLICATION_MESSAGES.coverLetterLength],
  ])('rejects the cover letter %j', (coverLetter, message) => {
    expect(validateApplication({ coverLetter, resumeUrl: '' })).toEqual({ coverLetter: message });
  });

  it('accepts the boundary lengths, counting characters like the API', () => {
    expect(validateApplication({ coverLetter: 'x'.repeat(20), resumeUrl: '' })).toEqual({});
    expect(validateApplication({ coverLetter: '😀'.repeat(1000), resumeUrl: '' })).toEqual({});
  });

  it.each([
    'example.com/cv.pdf',
    'ftp://example.com/cv.pdf',
    'javascript:alert(1)',
    'http:example.com',
    'https://',
    'https://exa mple.com/cv',
    `https://example.com/${'a'.repeat(2029)}`,
  ])('rejects the résumé link %j', (resumeUrl) => {
    expect(validateApplication({ coverLetter: LETTER, resumeUrl })).toEqual({
      resumeUrl: APPLICATION_MESSAGES.resumeUrlInvalid,
    });
  });

  it.each(['https://example.com/cv.pdf', ' http://localhost:8080/cv ', 'HTTPS://EXAMPLE.COM'])(
    'accepts the résumé link %j',
    (resumeUrl) => {
      expect(validateApplication({ coverLetter: LETTER, resumeUrl })).toEqual({});
    },
  );
});

describe('isHttpUrl', () => {
  it('requires an absolute http(s) address with a host', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    expect(isHttpUrl('mailto:ada@example.com')).toBe(false);
    expect(isHttpUrl('//example.com')).toBe(false);
  });

  it.each(['\u0007', '\u00a0', '\u200b', '\u202e', '\u2028'])(
    'refuses the invisible character %j, as the API does',
    (character) => {
      expect(isHttpUrl(`https://example.com/${character}cv.pdf`)).toBe(false);
    },
  );

  it('accepts non-ASCII letters, which the API also accepts', () => {
    expect(isHttpUrl('https://example.com/lebenslauf-müller.pdf')).toBe(true);
  });
});

describe('submissionFromDraft', () => {
  it('trims the values and sends a blank résumé link as null', () => {
    expect(submissionFromDraft({ coverLetter: `  ${LETTER}\n`, resumeUrl: '   ' })).toEqual({
      coverLetter: LETTER,
      resumeUrl: null,
    });
    expect(
      submissionFromDraft({ coverLetter: LETTER, resumeUrl: ' https://example.com/cv ' }),
    ).toEqual({ coverLetter: LETTER, resumeUrl: 'https://example.com/cv' });
  });
});
