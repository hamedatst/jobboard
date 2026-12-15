import { describe, expect, it } from 'vitest';
import { isHttpUrl, toApplicationInput, validateApplication } from './applicationValidation';

const VALID = { coverLetter: 'I would love to join your team.', resumeUrl: '' };

describe('application form validation', () => {
  it('accepts a cover letter without a résumé link', () => {
    expect(validateApplication(VALID)).toEqual({});
  });

  it.each([
    ['', 'Enter a cover letter.'],
    ['   ', 'Enter a cover letter.'],
    ['x'.repeat(19), 'Your cover letter must be at least 20 characters.'],
    [`  ${'x'.repeat(19)}  `, 'Your cover letter must be at least 20 characters.'],
    ['x'.repeat(1001), 'Your cover letter must be at most 1,000 characters.'],
  ])('rejects the cover letter %j', (coverLetter, message) => {
    expect(validateApplication({ ...VALID, coverLetter })).toEqual({ coverLetter: message });
  });

  it.each(['x'.repeat(20), 'x'.repeat(1000), '🙂'.repeat(20)])(
    'accepts a cover letter of %#',
    (coverLetter) => {
      expect(validateApplication({ ...VALID, coverLetter })).toEqual({});
    },
  );

  it.each([
    'https://example.com/cv.pdf',
    'http://example.com',
    ' https://example.com/cv ',
    'HTTPS://EXAMPLE.COM/CV',
  ])('accepts the résumé link %j', (resumeUrl) => {
    expect(validateApplication({ ...VALID, resumeUrl })).toEqual({});
  });

  it.each([
    'example.com/cv.pdf',
    'ftp://example.com/cv.pdf',
    'javascript:alert(1)',
    'https://',
    'https://exa mple.com/cv',
    '/files/cv.pdf',
    `https://example.com/${'a'.repeat(2040)}`,
  ])('rejects the résumé link %j', (resumeUrl) => {
    expect(validateApplication({ ...VALID, resumeUrl })).toEqual({
      resumeUrl: 'Enter a full web address starting with https:// or http://, or leave it empty.',
    });
  });

  it('only treats http and https addresses as links', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('data:text/html,hi')).toBe(false);
  });

  it('trims values and sends an empty link as null', () => {
    expect(toApplicationInput({ coverLetter: `  ${VALID.coverLetter} `, resumeUrl: '  ' })).toEqual(
      { coverLetter: VALID.coverLetter, resumeUrl: null },
    );
    expect(toApplicationInput({ ...VALID, resumeUrl: ' https://example.com/cv ' }).resumeUrl).toBe(
      'https://example.com/cv',
    );
  });
});
