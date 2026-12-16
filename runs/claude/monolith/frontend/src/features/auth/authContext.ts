import { createContext } from 'react';
import type { Credentials, User } from '../../types/auth';
import type { StoredSession } from './sessionStorage';

/** Why the previous session ended, so the login page can explain it. */
export type SessionEndReason = 'logged-out' | 'expired';

export type AuthState =
  /** A stored token is being verified with `GET /api/auth/me`. */
  | { status: 'restoring'; session: StoredSession }
  /** A stored token could not be verified because the API was unreachable or failed. */
  | { status: 'unverified'; session: StoredSession }
  | { status: 'anonymous'; endReason: SessionEndReason | null }
  | { status: 'authenticated'; user: User; session: StoredSession };

export interface AuthContextValue {
  state: AuthState;
  /** Logs in and loads the user. Rejects with the API error so forms can explain it. */
  logIn: (credentials: Credentials) => Promise<User>;
  /** Client-side logout: discards the access token and the authenticated user. */
  logOut: () => void;
  /** Ends the session because the API rejected the token (HTTP 401), e.g. after expiry. */
  expireSession: () => void;
  /** Verifies an `unverified` session again, e.g. after a connection problem. */
  retrySessionCheck: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
