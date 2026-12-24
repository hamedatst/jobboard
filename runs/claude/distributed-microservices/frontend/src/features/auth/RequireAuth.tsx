import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

import { LOGIN_PATH } from '../../app/paths';
import type { Role } from '../../types/auth';
import { AccessDenied } from './AccessDenied';
import { returnTo } from './redirects';
import { useAuth } from './useAuth';

interface RequireAuthProps {
  children: ReactNode;
  /** Roles allowed to see the page; any signed-in user when omitted. */
  roles?: readonly Role[];
}

/**
 * Route guard: guests are sent to the sign-in page (and brought back afterwards); signed-in
 * users without an allowed role see an access-denied message. The API enforces the same rules.
 */
export function RequireAuth({ children, roles }: RequireAuthProps) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to={LOGIN_PATH} replace state={returnTo(location)} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <AccessDenied allowedRoles={roles} role={user.role} />;
  }
  return children;
}
