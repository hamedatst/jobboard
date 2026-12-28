import { createContext } from 'react';

import type { Credentials, Registration } from '../api/auth';
import type { User } from '../types/user';

export type AuthState =
  /** A stored token is being validated at startup. */
  | { status: 'restoring' }
  /** Not logged in. `sessionEnded` is set when a session expired or became invalid. */
  | { status: 'anonymous'; sessionEnded?: boolean }
  | { status: 'authenticated'; user: User; accessToken: string; expiresAt: number };

export interface AuthContextValue {
  state: AuthState;
  /** Logs in and stores the session; rejects with an `ApiError` on failure. */
  logIn: (credentials: Credentials) => Promise<User>;
  /** Creates an account without logging in; rejects with an `ApiError` on failure. */
  register: (registration: Registration) => Promise<User>;
  /** Discards the access token and the user state (client-side logout). */
  logOut: () => void;
  /**
   * Ends the session because the API rejected `accessToken` (HTTP 401), if it
   * is still the current token; the login page then explains what happened.
   */
  expireSession: (accessToken: string) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
