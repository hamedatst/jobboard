import type { Location } from 'react-router';
import { describe, expect, it } from 'vitest';

import { forwardReturn, readAuthNavigationState, returnTo } from './redirects';

function location(path: string, state: unknown = null): Location {
  const url = new URL(path, 'http://localhost');
  return { pathname: url.pathname, search: url.search, hash: url.hash, state, key: 'k' };
}

describe('returnTo', () => {
  it('returns to the current address', () => {
    expect(returnTo(location('/jobs/7?x=1#apply'))).toEqual({ from: '/jobs/7?x=1#apply' });
  });

  it('keeps the list the page was opened from, so its back link survives signing in', () => {
    const search = '/?q=engineer&work_mode=Hybrid&page=2';

    expect(returnTo(location('/jobs/7', { from: search, notice: { kind: 'created' } }))).toEqual({
      from: '/jobs/7',
      returnState: { from: search },
    });
  });

  it.each([{ from: 'https://evil.example' }, { from: '//evil.example' }, { from: 42 }, 'text'])(
    'ignores page state that is not an in-app path: %j',
    (state) => {
      expect(returnTo(location('/jobs/7', state))).toEqual({ from: '/jobs/7' });
    },
  );
});

describe('readAuthNavigationState', () => {
  it('returns an in-app path to continue to', () => {
    expect(readAuthNavigationState({ from: '/account?tab=1#top' })).toEqual({
      from: '/account?tab=1#top',
      returnState: undefined,
      notice: null,
    });
  });

  it.each([
    null,
    'string',
    { from: 42 },
    { from: 'https://evil.example' },
    { from: '//evil.example' },
    { from: '/\\evil.example' },
    { from: '/login' },
    { from: '/register?x=1' },
  ])('falls back to the home page for %j', (state) => {
    expect(readAuthNavigationState(state).from).toBe('/');
  });

  it('accepts only known notices', () => {
    expect(readAuthNavigationState({ notice: 'account-created' }).notice).toBe('account-created');
    expect(readAuthNavigationState({ notice: 'hacked' }).notice).toBeNull();
  });

  it('reads the state to give back to the returned-to page', () => {
    const state = { from: '/jobs/7', returnState: { from: '/?q=data&page=2', extra: true } };

    expect(readAuthNavigationState(state).returnState).toEqual({ from: '/?q=data&page=2' });
  });

  it.each([
    { from: '/jobs/7', returnState: { from: '//evil.example' } },
    { from: '/jobs/7', returnState: { from: 7 } },
    { from: '/jobs/7', returnState: 'text' },
    { from: 'https://evil.example', returnState: { from: '/?q=data' } },
  ])('drops return state that is unsafe or belongs to no valid target: %j', (state) => {
    expect(readAuthNavigationState(state).returnState).toBeUndefined();
  });
});

describe('forwardReturn', () => {
  it('passes the return target on to the other authentication page', () => {
    expect(forwardReturn({ from: '/jobs/7', returnState: { from: '/?page=2' } })).toEqual({
      from: '/jobs/7',
      returnState: { from: '/?page=2' },
    });
    expect(forwardReturn({ from: '/account', returnState: undefined })).toEqual({
      from: '/account',
    });
  });
});
