import { describe, expect, it } from 'vitest';

import { isHttpUrl } from './url';

describe('isHttpUrl', () => {
  it.each([
    'https://example.com',
    'http://example.com/cv.pdf',
    'HTTPS://Example.com/CV.pdf',
    'https://cv.example.org/people/ada?format=pdf#page=2',
    'http://localhost:8080/resume.pdf',
  ])('accepts %s', (value) => {
    expect(isHttpUrl(value)).toBe(true);
  });

  it.each([
    '',
    'example.com/cv.pdf',
    '//example.com/cv.pdf',
    '/cv.pdf',
    'http:example.com',
    'https:/example.com',
    'https://',
    'ftp://example.com/cv.pdf',
    'mailto:ada@example.com',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://exa mple.com',
    ' https://example.com',
  ])('refuses %j', (value) => {
    expect(isHttpUrl(value)).toBe(false);
  });
});
