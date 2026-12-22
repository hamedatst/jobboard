import { describe, expect, it } from 'vitest';

import { readAuthNavigationState } from './redirects';

describe('readAuthNavigationState', () => {
  it('returns an in-app path to continue to', () => {
    expect(readAuthNavigationState({ from: '/account?tab=1#top' })).toEqual({
      from: '/account?tab=1#top',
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
});
