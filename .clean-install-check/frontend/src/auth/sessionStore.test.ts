import { describe, expect, it, vi } from 'vitest';

import {
  SESSION_STORAGE_KEY,
  clearStoredSession,
  readStoredSession,
  storeSession,
} from './sessionStore';

const NOW = 1_000_000;

describe('session storage', () => {
  it('stores and reads back an unexpired session', () => {
    storeSession({ accessToken: 'token', expiresAt: NOW + 1 });

    expect(readStoredSession(NOW)).toEqual({ accessToken: 'token', expiresAt: NOW + 1 });
  });

  it('removes the session on logout', () => {
    storeSession({ accessToken: 'token', expiresAt: NOW + 1 });

    clearStoredSession();

    expect(readStoredSession(NOW)).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('discards an expired session', () => {
    storeSession({ accessToken: 'token', expiresAt: NOW });

    expect(readStoredSession(NOW)).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it.each([
    ['invalid JSON', '{not json'],
    ['a missing token', JSON.stringify({ expiresAt: NOW + 1 })],
    ['an empty token', JSON.stringify({ accessToken: '', expiresAt: NOW + 1 })],
    ['a non-numeric expiry', JSON.stringify({ accessToken: 'token', expiresAt: 'later' })],
    ['a non-object value', JSON.stringify('token')],
  ])('discards a stored value with %s', (_case, raw) => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, raw);

    expect(readStoredSession(NOW)).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('treats unavailable storage as no session instead of failing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    expect(() => {
      storeSession({ accessToken: 'token', expiresAt: NOW + 1 });
    }).not.toThrow();
    expect(readStoredSession(NOW)).toBeNull();
  });
});
