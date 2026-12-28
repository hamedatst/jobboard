import { describe, expect, it } from 'vitest';

import {
  forwardedReturnState,
  isLoginRequired,
  pathOf,
  readNotice,
  redirectTarget,
  redirectTargetState,
  returnStateFor,
} from './locationState';

const RESULTS =
  '/jobs?q=engineer&location=berlin&work_mode=Remote&employment_type=Full-time&page=2';

function locationAt(path: string, state: unknown) {
  const url = new URL(path, 'http://localhost');
  return { pathname: url.pathname, search: url.search, hash: url.hash, state };
}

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
    expect(pathOf({ pathname: '/jobs', search: '?q=react', hash: '#top' })).toBe(
      '/jobs?q=react#top',
    );
  });
});

describe('return to a page after logging in', () => {
  it('returns to the current page and keeps where it was opened from', () => {
    expect(returnStateFor(locationAt('/jobs/7', { from: RESULTS, notice: 'Saved.' }))).toEqual({
      from: '/jobs/7',
      fromState: { from: RESULTS },
    });
  });

  it('returns to the current page alone if its origin is unknown', () => {
    expect(returnStateFor(locationAt('/jobs/7?x=1#top', null))).toEqual({
      from: '/jobs/7?x=1#top',
    });
    expect(returnStateFor(locationAt('/jobs/7', { from: 'https://evil.example' }))).toEqual({
      from: '/jobs/7',
    });
  });

  it('restores the origin of the target page after logging in', () => {
    const loginState = returnStateFor(locationAt('/jobs/7', { from: RESULTS }));

    expect(redirectTarget(loginState)).toBe('/jobs/7');
    expect(redirectTargetState(loginState)).toEqual({ from: RESULTS });
  });

  it.each([
    ['no state', null],
    ['no `fromState`', { from: '/jobs/7' }],
    ['a non-object `fromState`', { fromState: RESULTS }],
    ['an absolute URL', { fromState: { from: 'https://evil.example/phish' } }],
    ['a protocol-relative URL', { fromState: { from: '//evil.example/phish' } }],
  ])('restores nothing for %s', (_case, state) => {
    expect(redirectTargetState(state)).toEqual({});
  });

  it('passes the return information on between the login and registration pages', () => {
    expect(
      forwardedReturnState({ from: '/jobs/7', fromState: { from: RESULTS }, notice: 'x' }),
    ).toEqual({ from: '/jobs/7', fromState: { from: RESULTS } });
    expect(forwardedReturnState({ loginRequired: true })).toEqual({ from: '/' });
  });
});
