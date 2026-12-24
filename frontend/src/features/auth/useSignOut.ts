import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import { LOGIN_PATH } from '../../app/paths';
import { useAuth } from './useAuth';

/**
 * Signs out, then shows the sign-in page (which confirms the sign-out).
 *
 * The navigation replaces the current history entry: on a protected page the route guard
 * redirects (with `replace`) at the same time, and a push would leave two sign-in entries.
 * It also keeps Back from returning to a page that needed the session.
 */
export function useSignOut(): () => void {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return useCallback(() => {
    signOut();
    void navigate(LOGIN_PATH, { replace: true });
  }, [signOut, navigate]);
}
