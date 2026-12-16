import type { User } from '../../types/auth';
import { useAuth } from './useAuth';

export interface ActiveSession {
  user: User;
  accessToken: string;
  /** Ends the session after the API rejected the token (HTTP 401). */
  expireSession: () => void;
}

/** The logged-in user and access token, or `null` for visitors and while a login is checked. */
export function useSession(): ActiveSession | null {
  const { state, expireSession } = useAuth();
  if (state.status !== 'authenticated') {
    return null;
  }
  return { user: state.user, accessToken: state.session.accessToken, expireSession };
}
