import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import type { UserRole } from "../../types/auth";
import { Alert } from "../ui/Alert";
import { ButtonLink } from "../ui/ButtonLink";
import { Card } from "../ui/Card";
import { LoadingState } from "../ui/LoadingState";
import styles from "./ProtectedRoute.module.css";

export interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <div className={styles.centered}>
        <LoadingState
          label="Verifying authentication session"
          message="Verifying your session…"
        />
      </div>
    );
  }

  if (status !== "authenticated" || !user) {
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
      <div className={styles.centered}>
        <Card aria-labelledby="access-restricted-heading">
          <div className={styles.restrictedBody}>
            <h1 id="access-restricted-heading" className={styles.restrictedTitle}>
              Access restricted
            </h1>
            <Alert variant="warning" title="Insufficient permissions">
              Your current account role ({user.role}) does not have permission to view this page.
            </Alert>
            <div className={styles.actions}>
              <ButtonLink to="/account">Go to my account</ButtonLink>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
