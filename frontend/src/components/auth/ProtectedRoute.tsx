import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";

import { useAuth } from "../../hooks/useAuth";
import type { UserRole } from "../../types/auth";
import { Alert } from "../ui/Alert";
import { Card } from "../ui/Card";
import { LoadingState } from "../ui/LoadingState";
import styles from "./ProtectedRoute.module.css";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading, consumeJustLoggedOut } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <Card as="section" ariaLabelledBy="session-loading-heading">
        <h1 id="session-loading-heading" className={styles.heading}>
          Verifying session
        </h1>
        <LoadingState
          title="Checking your account session"
          message="Please wait while we verify your authentication status."
        />
      </Card>
    );
  }

  if (!isAuthenticated || !user) {
    if (consumeJustLoggedOut()) {
      return <Navigate to="/login" replace state={{ loggedOut: true }} />;
    }
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname, reason: "auth_required" }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <Card as="section" ariaLabelledBy="access-restricted-heading">
        <h1 id="access-restricted-heading" className={styles.heading}>
          Access restricted
        </h1>
        <Alert
          tone="danger"
          title="Insufficient permissions"
          message={`Your ${user.role} account does not have permission to view this page.`}
          role="alert"
        />
        <p className={styles.returnAction}>
          <Link to="/account">Return to your account</Link>
        </p>
      </Card>
    );
  }

  return <>{children}</>;
}
