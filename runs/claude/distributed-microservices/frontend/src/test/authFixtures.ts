import { SESSION_STORAGE_KEY } from '../features/auth/sessionStore';
import type { Session, User } from '../types/auth';
import { HEALTHY_PLATFORM, jsonResponse } from './fetchMocks';

export const CANDIDATE: User = { id: 1, email: 'ada@example.com', role: 'Candidate' };
export const EMPLOYER: User = { id: 2, email: 'grace@example.com', role: 'Employer' };
export const PASSWORD = 'correct horse battery';
export const HOUR_MS = 60 * 60 * 1000;

/** Persists a session as a previous visit would have, before the app starts. */
export function storeSession(
  user: User = CANDIDATE,
  { accessToken = 'stored-token', expiresInMs = HOUR_MS } = {},
): Session {
  const session: Session = { accessToken, expiresAt: Date.now() + expiresInMs, user };
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function storedSession(): unknown {
  const raw = localStorage.getItem(SESSION_STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

export function loginResponse(user: User = CANDIDATE, accessToken = 'issued-token'): Response {
  return jsonResponse(200, {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 3600,
    user,
  });
}

export const healthy = () => jsonResponse(200, HEALTHY_PLATFORM);
export const unauthorized = () =>
  jsonResponse(401, { detail: 'Authentication required: provide a valid access token.' });
