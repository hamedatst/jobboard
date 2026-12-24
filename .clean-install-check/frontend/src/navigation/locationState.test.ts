import { describe, expect, it } from 'vitest';

import { isLoginRequired, pathOf, readNotice, redirectTarget } from './locationState';

describe('redirectTarget', () => {
  it('returns the internal path stored in `from`', () => {
    expect(redirectTarget({ from: '/jobs/7?tab=apply#form' })).toBe('/jobs/7?tab=apply#form');
  });

  it.each([
    ['no state', null],
    ['no `from`', { notice: 'Hi' }],
    ['a non-string `from`', { from: 42 }],
    ['an absolute URL', { from: 'https://evil.example/phish' }],
    ['a protocol-relative URL', { from: '//evil.example/phish' }],
    ['a backslash URL', { from: '/\\evil.example' }],
    ['a relative path', { from: 'jobs' }],
  ])('falls back to the home page for %s', (_case, state) => {
    expect(redirectTarget(state)).toBe('/');
    expect(redirectTarget(state, '/fallback')).toBe('/fallback');
  });
});

describe('location state readers', () => {
  it('reads a notice only when it is a non-empty string', () => {
    expect(readNotice({ notice: 'You have been logged out.' })).toBe('You have been logged out.');
    expect(readNotice({ notice: '' })).toBeUndefined();
    expect(readNotice({ notice: 1 })).toBeUndefined();
    expect(readNotice(undefined)).toBeUndefined();
  });

  it('detects a redirect from a protected page', () => {
    expect(isLoginRequired({ loginRequired: true })).toBe(true);
    expect(isLoginRequired({ loginRequired: 'yes' })).toBe(false);
    expect(isLoginRequired(null)).toBe(false);
  });

  it('combines path, query and fragment', () => {
    expect(pathOf({ pathname: '/jobs', search: '?q=react', hash: '#top' })).toBe('/jobs?q=react#top');
  });
});
