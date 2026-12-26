import { useHealthCheck } from "../../hooks/useHealthCheck";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";
import styles from "./ServiceStatusBar.module.css";

export function ServiceStatusBar() {
  const { status, data, errorMessage, checkedAt, refresh } = useHealthCheck();

  const badgeTone =
    status === "healthy" ? "success" : status === "loading" ? "neutral" : "danger";
  const badgeLabel =
    status === "healthy"
      ? "Operational"
      : status === "loading"
        ? "Checking status"
        : "Service unavailable";

  return (
    <Card as="section" ariaLabelledBy="service-status-heading">
      <div className={styles.header}>
        <div>
          <h2 id="service-status-heading" className={styles.title}>
            Service status
          </h2>
          <p className={styles.subtitle}>
            Live connectivity between the frontend, FastAPI backend, and PostgreSQL database.
          </p>
        </div>
        <div aria-live="polite">
          <StatusBadge tone={badgeTone} label={badgeLabel} />
        </div>
      </div>

      <div className={styles.body} aria-live="polite">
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

        <div className={styles.actions}>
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
  );
}
