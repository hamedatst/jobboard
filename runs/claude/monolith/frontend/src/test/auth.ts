import { writeStoredSession, type StoredSession } from '../features/auth/sessionStorage';
import type { User } from '../types/auth';
import { jsonResponse } from './http';

export const CANDIDATE: User = { id: 1, email: 'candidate@example.com', role: 'Candidate' };
export const EMPLOYER: User = { id: 2, email: 'employer@example.com', role: 'Employer' };

export const STORED_TOKEN = 'stored-access-token';
export const ONE_HOUR_MS = 60 * 60 * 1000;

/** Simulates a login from an earlier visit by storing an unexpired session. */
export function storeSession(overrides: Partial<StoredSession> = {}): StoredSession {
  const session = { accessToken: STORED_TOKEN, expiresAt: Date.now() + ONE_HOUR_MS, ...overrides };
  writeStoredSession(session);
  return session;
}

export function tokenResponse(accessToken = 'issued-access-token', expiresIn = 3600): Response {
  return jsonResponse(200, {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: expiresIn,
  });
}

export function userResponse(user: User, status = 200): Response {
  return jsonResponse(status, user);
}

export function errorResponse(status: number, detail: unknown = 'Request failed.'): Response {
  return jsonResponse(status, { detail });
}
