import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import type { LoginPageState } from './navigationState';
import { useAuth } from './useAuth';

/**
 * Logs out on this device and shows the login page with a confirmation. Protected pages
 * then require logging in again.
 */
export function useLogOut(): () => void {
  const { logOut } = useAuth();
  const navigate = useNavigate();

  return useCallback(() => {
    logOut();
    const state: LoginPageState = { notice: 'logged-out' };
    void navigate('/login', { state });
  }, [logOut, navigate]);
}
