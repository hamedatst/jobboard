import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import { formatDateTime } from "../utils/date";
import styles from "./AccountPage.module.css";

export function AccountPage() {
  usePageTitle("My Account");

  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  if (!user) {
    return null;
  }

  async function handleRefreshProfile() {
    setFeedback(null);
    setIsRefreshing(true);
    try {
      const updated = await refreshUser();
      if (!updated) {
        navigate("/login", {
          replace: true,
          state: { notice: "Your session has expired. Please log in again." },
        });
        return;
      }
      setFeedback({
        variant: "success",
        message: "Account details verified with the backend.",
      });
    } catch {
      setFeedback({
        variant: "error",
        message: "Unable to verify your account with the backend right now.",
      });
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleLogout() {
    logout();
    navigate("/login", {
      replace: true,
      state: { notice: "You have been logged out." },
    });
  }

  const roleCapabilities =
    user.role === "Employer"
      ? [
          "Publish and edit your own job opportunities.",
          "Close your active job postings while preserving submitted applications.",
          "Review applicants and update application statuses for jobs you own.",
        ]
      : [
          "Browse and filter published job opportunities.",
          "Submit applications with a cover letter and optional résumé URL.",
          "Track the review status of your submitted applications.",
        ];

  return (
    <div className={styles.page}>
      <PageHeader
        title="My Account"
        subtitle={
          <>
            Signed in and verified via <code>GET /api/auth/me</code>.
          </>
        }
        trailing={<StatusBadge tone="success" label="Authenticated" />}
      />

      <div className={styles.grid}>
        <Card aria-labelledby="profile-details-heading" aria-busy={isRefreshing}>
          <div className={styles.cardHeader}>
            <h2 id="profile-details-heading" className={styles.sectionTitle}>
              Account Details
            </h2>
            <StatusBadge
              tone={user.role === "Employer" ? "neutral" : "success"}
              label={user.role}
            />
          </div>

          {feedback && (
            <div className={styles.feedback}>
              <Alert variant={feedback.variant}>{feedback.message}</Alert>
            </div>
          )}

          <dl className={styles.details}>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Email address</dt>
              <dd className={styles.detailValue}>{user.email}</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Account role</dt>
              <dd className={styles.detailValue}>{user.role}</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Account ID</dt>
              <dd className={styles.detailValue}>#{user.id}</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Created</dt>
              <dd className={styles.detailValue}>
                <time dateTime={user.created_at}>{formatDateTime(user.created_at)}</time>
              </dd>
            </div>
          </dl>

          <div className={styles.actions}>
            <Button
              variant="secondary"
              onClick={handleRefreshProfile}
              disabled={isRefreshing}
            >
              {isRefreshing ? "Verifying…" : "Verify session"}
            </Button>
            <Button variant="primary" onClick={handleLogout}>
              Log out
            </Button>
          </div>
        </Card>

        <Card aria-labelledby="role-permissions-heading">
          <h2 id="role-permissions-heading" className={styles.sectionTitle}>
            {user.role} Access
          </h2>
          <ul className={styles.capabilitiesList}>
            {roleCapabilities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className={styles.sessionNote}>
            Logging out clears your access token and session state from this browser. Protected
            pages will require you to log in again.
          </p>
          <div className={styles.actions}>
            {user.role === "Employer" ? (
              <Link to="/employer/jobs">Manage my job postings →</Link>
            ) : (
              <>
                <Link to="/applications">View my applications →</Link>
                <Link to="/">Browse published jobs →</Link>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
