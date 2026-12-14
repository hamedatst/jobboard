import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { StatusBadge } from "./StatusBadge";
import type { UserRole } from "../types/auth";
import styles from "./ProtectedRoute.module.css";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: readonly UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <section className={styles.card} role="status" aria-live="polite">
        <StatusBadge tone="loading" label="Verifying session" />
        <h1 className={styles.title}>Checking authentication status</h1>
        <p className={styles.message}>
          Verifying your active access token with the backend service...
        </p>
      </section>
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
      <section className={styles.card} role="alert">
        <StatusBadge tone="error" label="Access Denied" />
        <h1 className={styles.title}>Insufficient permissions</h1>
        <p className={styles.message}>
          Your signed-in role ({user.role}) does not have permission to view this page.
        </p>
        <Link className={styles.link} to="/account">
          Go to my account
        </Link>
      </section>
    );
  }

  return <>{children}</>;
}
