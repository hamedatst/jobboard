import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import ui from "../styles/ui.module.css";
import type { UserRole } from "../types/auth";
import { StatePanel } from "./StatePanel";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: readonly UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <StatePanel tone="loading" title="Checking authentication status">
        <p>Verifying your active access token with the backend service...</p>
      </StatePanel>
    );
  }

  if (status === "unauthenticated" || user === null) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          notice: "Please log in to access that page.",
        }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <StatePanel
        tone="error"
        title="Insufficient permissions"
        action={
          <Link className={ui.primaryButton} to="/account">
            Go to my account
          </Link>
        }
      >
        <p>
          Access denied. Your signed-in role ({user.role}) does not have permission to view this
          page.
        </p>
      </StatePanel>
    );
  }

  return <>{children}</>;
}
