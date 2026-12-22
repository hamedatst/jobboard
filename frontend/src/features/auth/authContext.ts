import { createContext } from 'react';

import type { Credentials, Registration, Session, User } from '../../types/auth';

/** Why the last session ended: signed out by the user, or expired / rejected by the API. */
export type SessionEnd = 'signed-out' | 'expired';

export interface AuthContextValue {
  /** The signed-in session, or `null` for guests. */
  session: Session | null;
  user: User | null;
  /** Set when a session ends; cleared by the next sign-in or {@link acknowledgeSessionEnd}. */
  sessionEnd: SessionEnd | null;
  /** Logs in and stores the session; rejects with an `ApiError` on failure. */
  signIn: (credentials: Credentials) => Promise<User>;
  /**
   * Creates an account, then signs in with the same credentials. Rejects with an `ApiError`
   * when registration fails, or {@link AccountCreatedError} when only the sign-in failed.
   */
  register: (registration: Registration) => Promise<User>;
  /** Clears the access token and the user state. Logout is client-side only. */
  signOut: () => void;
  /** Ends a session whose token the API rejected (HTTP 401). */
  endRejectedSession: () => void;
  acknowledgeSessionEnd: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

/** Registration succeeded but the automatic sign-in that follows it did not. */
export class AccountCreatedError extends Error {
  constructor(options?: ErrorOptions) {
    super('Your account was created. Sign in to continue.', options);
    this.name = 'AccountCreatedError';
  }
}
