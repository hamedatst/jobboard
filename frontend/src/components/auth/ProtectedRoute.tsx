import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";

import { useAuth } from "../../hooks/useAuth";
import type { UserRole } from "../../types/auth";
import { Alert } from "../ui/Alert";
import { Card } from "../ui/Card";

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
        <h1 id="session-loading-heading" style={{ fontSize: "1.25rem", marginBottom: "0.75rem" }}>
          Verifying session
        </h1>
        <Alert
          tone="info"
          title="Checking your account session"
          message="Please wait while we verify your authentication status."
          role="status"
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
        <h1
          id="access-restricted-heading"
          style={{ fontSize: "1.5rem", marginBottom: "0.75rem" }}
        >
          Access restricted
        </h1>
        <Alert
          tone="danger"
          title="Insufficient permissions"
          message={`Your ${user.role} account does not have permission to view this page.`}
          role="alert"
        />
        <p style={{ marginTop: "1rem", marginBottom: 0 }}>
          <Link to="/account">Return to your account</Link>
        </p>
      </Card>
    );
  }

  return <>{children}</>;
}
