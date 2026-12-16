import { describe, expect, it, vi } from 'vitest';
import {
  SESSION_STORAGE_KEY,
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from './sessionStorage';

const SESSION = { accessToken: 'abc.def.ghi', expiresAt: Date.now() + 60_000 };

describe('session storage', () => {
  it('stores, reads, and clears the session', () => {
    writeStoredSession(SESSION);

    expect(readStoredSession()).toEqual(SESSION);

    clearStoredSession();

    expect(readStoredSession()).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('stores only the token and its expiry time', () => {
    writeStoredSession(SESSION);

    expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? '')).toEqual(SESSION);
  });

  it('discards an expired session', () => {
    writeStoredSession({ ...SESSION, expiresAt: 1_000 });

    expect(readStoredSession(2_000)).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it.each(['not json', '{}', '{"accessToken":"","expiresAt":9999999999999}', '[]', 'null'])(
    'discards malformed data: %s',
    (raw) => {
      window.localStorage.setItem(SESSION_STORAGE_KEY, raw);

      expect(readStoredSession()).toBeNull();
      expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    },
  );

  it('keeps working when storage is unavailable', () => {
    const unavailable = () => {
      throw new DOMException('Storage is disabled.', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(unavailable);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(unavailable);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(unavailable);

    expect(() => {
      writeStoredSession(SESSION);
      clearStoredSession();
    }).not.toThrow();
    expect(readStoredSession()).toBeNull();
  });
});
