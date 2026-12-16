import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { FormattedTime } from "../components/FormattedTime";
import { PageHeader } from "../components/PageHeader";
import { StatusBadge } from "../components/StatusBadge";
import { StatusBanner } from "../components/StatusBanner";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import styles from "./AccountPage.module.css";

export function AccountPage() {
  useDocumentTitle("Account Overview");
  const { user, refreshCurrentUser, logout } = useAuth();
  const navigate = useNavigate();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (user === null) {
    return null;
  }

  const handleRefreshProfile = async () => {
    setIsRefreshing(true);
    setFeedback(null);
    setErrorMessage(null);
    try {
      const updated = await refreshCurrentUser();
      if (updated) {
        setFeedback("Current account session verified with GET /api/auth/me.");
      }
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to verify current session.";
      setErrorMessage(message);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const roleSummary =
    user.role === "Employer"
      ? "Employer account — authorized to publish and manage jobs and review applicants."
      : "Candidate account — authorized to apply for published jobs and track submitted applications.";

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Protected Account"
        title="Account Overview"
        aside={<StatusBadge tone="healthy" label="Authenticated" />}
      />

      <section className={ui.card} aria-labelledby="account-details-heading">
        <h2 id="account-details-heading" className={styles.cardTitle}>
          Signed-in Profile
        </h2>

        {feedback && (
          <StatusBanner tone="success" role="status">
            {feedback}
          </StatusBanner>
        )}

        {errorMessage && <StatusBanner tone="error">{errorMessage}</StatusBanner>}

        <dl className={styles.details}>
          <div className={styles.row}>
            <dt className={styles.term}>Email address</dt>
            <dd className={styles.value}>{user.email}</dd>
          </div>
          <div className={styles.row}>
            <dt className={styles.term}>Account role</dt>
            <dd className={styles.value}>
              <StatusBadge tone="info" label={user.role} />
            </dd>
          </div>
          <div className={styles.row}>
            <dt className={styles.term}>Account ID</dt>
            <dd className={`${styles.value} ${styles.mono}`}>{user.id}</dd>
          </div>
          <div className={styles.row}>
            <dt className={styles.term}>Registered</dt>
            <dd className={styles.value}>
              <FormattedTime isoString={user.created_at} />
            </dd>
          </div>
          <div className={styles.row}>
            <dt className={styles.term}>Permissions</dt>
            <dd className={styles.value}>{roleSummary}</dd>
          </div>
        </dl>

        <div className={`${ui.actionsRow} ${styles.actions}`}>
          {user.role === "Candidate" && (
            <Link className={ui.primaryButton} to="/applications">
              My applications
            </Link>
          )}
          {user.role === "Employer" && (
            <Link className={ui.primaryButton} to="/employer/jobs">
              Manage job postings
            </Link>
          )}
          <button
            type="button"
            className={ui.secondaryButton}
            onClick={handleRefreshProfile}
            disabled={isRefreshing}
          >
            {isRefreshing ? "Verifying session..." : "Verify session"}
          </button>
          <button type="button" className={ui.secondaryButton} onClick={handleLogout}>
            Log out
          </button>
        </div>
      </section>
    </div>
  );
}
