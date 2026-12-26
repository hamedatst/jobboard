import { Link } from "react-router-dom";

import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import { useHealthCheck } from "../hooks/useHealthCheck";
import styles from "./HomePage.module.css";

export function HomePage() {
  const { status, data, errorMessage, checkedAt, refresh } = useHealthCheck();
  const { user, isAuthenticated } = useAuth();

  const badgeTone =
    status === "healthy" ? "success" : status === "loading" ? "neutral" : "danger";
  const badgeLabel =
    status === "healthy"
      ? "Operational"
      : status === "loading"
        ? "Checking status"
        : "Service unavailable";

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="hero-heading">
        <span className={styles.eyebrow}>Recruitment Platform</span>
        <h1 id="hero-heading" className={styles.title}>
          Connect employers and job seekers in one place
        </h1>
        <p className={styles.subtitle}>
          JobBoard provides clear job listings, focused search and filtering, and direct
          application tracking for candidates and employers.
        </p>

        <div className={styles.heroActions}>
          {isAuthenticated && user ? (
            <>
              <Link to="/account" className={styles.heroLinkPrimary}>
                View my account
              </Link>
              <p className={styles.signedInNote}>
                Signed in as <strong>{user.email}</strong> ({user.role})
              </p>
            </>
          ) : (
            <>
              <Link to="/register" className={styles.heroLinkPrimary}>
                Create an account
              </Link>
              <Link to="/login" className={styles.heroLinkSecondary}>
                Log in
              </Link>
            </>
          )}
        </div>
      </section>

      <Card as="section" ariaLabelledBy="service-status-heading">
        <div className={styles.statusHeader}>
          <div>
            <h2 id="service-status-heading" className={styles.sectionTitle}>
              Service status
            </h2>
            <p className={styles.sectionDescription}>
              Live connectivity between the web frontend, FastAPI backend, and PostgreSQL database.
            </p>
          </div>
          <div aria-live="polite">
            <StatusBadge tone={badgeTone} label={badgeLabel} />
          </div>
        </div>

        <div className={styles.statusBody} aria-live="polite">
          {status === "loading" && (
            <Alert
              tone="info"
              title="Checking service availability"
              message="Contacting the backend health endpoint and verifying PostgreSQL connectivity."
              role="status"
            />
          )}

          {status === "unavailable" && (
            <Alert
              tone="danger"
              title="Service currently unavailable"
              message={
                errorMessage ??
                "Unable to verify backend and database availability. Please retry shortly."
              }
              role="alert"
            />
          )}

          {status === "healthy" && data && (
            <dl className={styles.metrics}>
              <div className={styles.metricItem}>
                <dt className={styles.metricLabel}>Backend API</dt>
                <dd className={styles.metricValue}>Connected</dd>
              </div>
              <div className={styles.metricItem}>
                <dt className={styles.metricLabel}>PostgreSQL Database</dt>
                <dd className={styles.metricValue}>
                  {data.database === "ok" ? "Connected" : "Unavailable"}
                </dd>
              </div>
            </dl>
          )}

          <div className={styles.statusActions}>
            <p className={styles.timestamp}>
              {checkedAt ? `Last checked at ${checkedAt}` : "Awaiting initial health response"}
            </p>
            <Button
              variant="secondary"
              onClick={refresh}
              disabled={status === "loading"}
              aria-label="Refresh backend and database health status"
            >
              {status === "loading" ? "Checking..." : "Refresh status"}
            </Button>
          </div>
        </div>
      </Card>

      <section aria-label="Platform capabilities" className={styles.rolesGrid}>
        <Card as="article">
          <h2 className={styles.roleHeading}>For job seekers</h2>
          <p className={styles.roleText}>
            Browse published opportunities, filter by location, work mode, and employment type,
            submit applications, and follow review statuses.
          </p>
        </Card>

        <Card as="article">
          <h2 className={styles.roleHeading}>For employers</h2>
          <p className={styles.roleText}>
            Publish and update job postings, manage open or closed roles, review candidate
            applications, and record application decisions.
          </p>
        </Card>
      </section>
    </div>
  );
}
