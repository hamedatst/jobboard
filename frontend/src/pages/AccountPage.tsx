import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import styles from "./AccountPage.module.css";

function formatAccountDate(isoDate?: string): string {
  if (!isoDate) {
    return "Available";
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AccountPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "danger";
    title: string;
    message: string;
  } | null>(null);

  if (!user) {
    return null;
  }

  async function handleRefreshSession() {
    setFeedback(null);
    setIsRefreshing(true);
    try {
      const updated = await refreshUser();
      if (updated) {
        setFeedback({
          tone: "success",
          title: "Session verified",
          message: `Authenticated session confirmed for ${updated.email}.`,
        });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        navigate("/login", {
          replace: true,
          state: { reason: "auth_required" },
        });
        return;
      }
      setFeedback({
        tone: "danger",
        title: "Verification failed",
        message: "Unable to verify your session right now. Please try again.",
      });
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleLogout() {
    logout();
    navigate("/login", { replace: true, state: { loggedOut: true } });
  }

  const isEmployer = user.role === "Employer";

  return (
    <div className={styles.page}>
      <Card as="section" ariaLabelledBy="account-heading">
        <div className={styles.headerRow}>
          <div>
            <h1 id="account-heading" className={styles.title}>
              Account overview
            </h1>
            <p className={styles.subtitle}>
              Active authenticated session validated with the backend identity service.
            </p>
          </div>
          <StatusBadge tone="success" label={`${user.role} account`} />
        </div>

        {feedback && (
          <div style={{ marginTop: "1rem" }} aria-live="polite">
            <Alert
              tone={feedback.tone}
              title={feedback.title}
              message={feedback.message}
              role={feedback.tone === "danger" ? "alert" : "status"}
            />
          </div>
        )}

        <dl className={styles.detailsGrid}>
          <div className={styles.detailBox}>
            <dt className={styles.detailLabel}>Email address</dt>
            <dd className={styles.detailValue}>{user.email}</dd>
          </div>
          <div className={styles.detailBox}>
            <dt className={styles.detailLabel}>Assigned role</dt>
            <dd className={styles.detailValue}>{user.role}</dd>
          </div>
          <div className={styles.detailBox}>
            <dt className={styles.detailLabel}>Account ID</dt>
            <dd className={styles.detailValue}>#{user.id}</dd>
          </div>
          <div className={styles.detailBox}>
            <dt className={styles.detailLabel}>Member since</dt>
            <dd className={styles.detailValue}>
              {user.created_at ? (
                <time dateTime={user.created_at}>{formatAccountDate(user.created_at)}</time>
              ) : (
                formatAccountDate(user.created_at)
              )}
            </dd>
          </div>
        </dl>

        <div className={styles.actions}>
          {isEmployer ? (
            <Link to="/employer/jobs">Manage my job postings</Link>
          ) : (
            <>
              <Link to="/me/applications">View my applications</Link>
              <Link to="/">Browse published jobs</Link>
            </>
          )}
          <Button
            variant="secondary"
            onClick={handleRefreshSession}
            disabled={isRefreshing}
          >
            {isRefreshing ? "Verifying session..." : "Verify session"}
          </Button>
          <Button variant="primary" onClick={handleLogout}>
            Log out
          </Button>
        </div>
      </Card>

      <Card as="section" ariaLabelledBy="role-access-heading">
        <h2 id="role-access-heading" className={styles.sectionHeading}>
          Role permissions ({user.role})
        </h2>
        <ul className={styles.permissionsList}>
          {isEmployer ? (
            <>
              <li>Publish, edit, and close your own job postings.</li>
              <li>View applicants and update application statuses for jobs you own.</li>
              <li>Cannot submit candidate applications or modify other employers&apos; jobs.</li>
            </>
          ) : (
            <>
              <li>Browse published jobs and submit applications to open roles.</li>
              <li>View your own submitted applications and current review statuses.</li>
              <li>Cannot publish or manage employer job postings or alter application statuses.</li>
            </>
          )}
        </ul>
      </Card>
    </div>
  );
}
