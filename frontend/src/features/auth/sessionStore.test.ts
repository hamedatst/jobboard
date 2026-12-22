import { afterEach, describe, expect, it, vi } from 'vitest';

import { CANDIDATE } from '../../test/authFixtures';
import type { Session } from '../../types/auth';
import {
  SESSION_STORAGE_KEY,
  clearSession,
  createSession,
  loadSession,
  parseSession,
  saveSession,
} from './sessionStore';

const NOW = 1_700_000_000_000;
const SESSION: Session = { accessToken: 'token', expiresAt: NOW + 60_000, user: CANDIDATE };

describe('session store', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes the expiry from the token lifetime on the client clock', () => {
    const session = createSession({ accessToken: 'token', expiresIn: 3600, user: CANDIDATE }, NOW);

    expect(session).toEqual({ accessToken: 'token', expiresAt: NOW + 3_600_000, user: CANDIDATE });
  });

  it('round-trips a saved session', () => {
    saveSession(SESSION);

    expect(loadSession(NOW)).toEqual(SESSION);
  });

  it('discards and removes an expired session', () => {
    saveSession(SESSION);

    expect(loadSession(SESSION.expiresAt)).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it.each([
    'not json',
    '{}',
    JSON.stringify({ ...SESSION, accessToken: '' }),
    JSON.stringify({ ...SESSION, expiresAt: 'tomorrow' }),
    JSON.stringify({ ...SESSION, user: { ...CANDIDATE, role: 'Admin' } }),
  ])('discards the malformed stored value %s', (raw) => {
    localStorage.setItem(SESSION_STORAGE_KEY, raw);

    expect(loadSession(NOW)).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('clears the stored session', () => {
    saveSession(SESSION);

    clearSession();

    expect(parseSession(localStorage.getItem(SESSION_STORAGE_KEY), NOW)).toBeNull();
  });

  it('tolerates unavailable storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });

    expect(() => {
      saveSession(SESSION);
    }).not.toThrow();
    expect(loadSession(NOW)).toBeNull();
  });
});
