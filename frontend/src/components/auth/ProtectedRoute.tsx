import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/auth';
import { Alert } from '../ui/Alert';
import { Card } from '../ui/Card';
import { Spinner } from '../ui/Spinner';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isInitializing, statusNotice } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <Card>
        <Spinner label="Verifying your session…" />
      </Card>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={
          statusNotice
            ? undefined
            : {
                from: location.pathname,
                notice: 'Please sign in to access that page.',
              }
        }
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <Card>
        <div className="form-stack">
          <h1 className="section-title">Access Restricted</h1>
          <Alert variant="error" title="Insufficient permissions">
            Your account role ({user.role}) does not have access to this section.
          </Alert>
          <div>
            <Link to="/account" className="btn btn--secondary">
              Return to your account
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  return <>{children}</>;
}
