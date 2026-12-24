import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';

import { LoadingState } from '../components/feedback/LoadingState';
import { returnStateFor, type AppLocationState } from '../navigation/locationState';
import { AccessDeniedPage } from '../pages/AccessDeniedPage';
import type { Role } from '../types/user';
import { useAuth } from './useAuth';

interface RequireAuthProps {
  /** Restricts the page to these roles; any signed-in account if omitted. */
  allowedRoles?: readonly Role[];
  /** The protected content; defaults to the matched child route. */
  children?: ReactNode;
}

/**
 * Route guard for protected pages. Guests are sent to the login page and
 * returned afterwards; accounts with another role see an access-denied page.
 * This only shapes the interface: the backend authorizes every request.
 */
export function RequireAuth({ allowedRoles, children }: RequireAuthProps) {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === 'restoring') {
    return <LoadingState label="Checking your session…" />;
  }

  if (state.status === 'anonymous') {
    const loginState: AppLocationState = { ...returnStateFor(location), loginRequired: true };
    return <Navigate to="/login" replace state={loginState} />;
  }

  if (allowedRoles && !allowedRoles.includes(state.user.role)) {
    return <AccessDeniedPage allowedRoles={allowedRoles} currentRole={state.user.role} />;
  }

  return children ?? <Outlet />;
}
