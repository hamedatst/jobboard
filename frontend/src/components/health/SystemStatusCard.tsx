import type { HealthState } from "../../types/health";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Spinner } from "../ui/Spinner";
import { StatusBadge, type StatusTone } from "../ui/StatusBadge";
import styles from "./SystemStatusCard.module.css";

export interface SystemStatusCardProps {
  state: HealthState;
  onRefresh: () => void;
}

function getBadgeProps(viewStatus: HealthState["viewStatus"]): {
  tone: StatusTone;
  label: string;
} {
  switch (viewStatus) {
    case "loading":
      return { tone: "neutral", label: "Checking status" };
    case "healthy":
      return { tone: "success", label: "Operational" };
    case "degraded":
      return { tone: "warning", label: "Database unavailable" };
    case "unreachable":
      return { tone: "error", label: "Backend unreachable" };
  }
}

function formatTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

export function SystemStatusCard({ state, onRefresh }: SystemStatusCardProps) {
  const badge = getBadgeProps(state.viewStatus);
  const isLoading = state.viewStatus === "loading";

  return (
    <Card aria-labelledby="system-status-heading" aria-busy={isLoading}>
      <div className={styles.header}>
        <div className={styles.headingGroup}>
          <h2 id="system-status-heading" className={styles.title}>
            System Health
          </h2>
          <p className={styles.subtitle}>
            Live connectivity check against <code className={styles.mono}>GET /api/health</code>
          </p>
        </div>
        <StatusBadge tone={badge.tone} label={badge.label} />
      </div>

      {isLoading && (
        <div className={styles.loadingRow}>
          <Spinner label="Checking backend and database availability" />
          <span>Checking backend API and PostgreSQL database connectivity…</span>
        </div>
      )}

      {!isLoading && state.viewStatus === "healthy" && state.data && (
        <>
          <Alert variant="success" title="All core services are available">
            The FastAPI backend and persistent PostgreSQL database responded normally.
          </Alert>

          <dl className={styles.details}>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Backend service</dt>
              <dd className={styles.detailValue}>{state.data.service}</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>PostgreSQL status</dt>
              <dd className={styles.detailValue}>Connected</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>HTTP response</dt>
              <dd className={styles.detailValue}>200 OK</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Last checked</dt>
              <dd className={styles.detailValue}>
                <time dateTime={state.data.timestamp}>{formatTimestamp(state.data.timestamp)}</time>
              </dd>
            </div>
          </dl>
        </>
      )}

      {!isLoading && state.viewStatus === "degraded" && state.data && (
        <>
          <Alert variant="warning" title="Database connection unavailable">
            {state.errorMessage}
          </Alert>

          <dl className={styles.details}>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Backend service</dt>
              <dd className={styles.detailValue}>{state.data.service}</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>PostgreSQL status</dt>
              <dd className={styles.detailValue}>Unavailable</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>HTTP response</dt>
              <dd className={styles.detailValue}>503 Service Unavailable</dd>
            </div>
            <div className={styles.detailItem}>
              <dt className={styles.detailLabel}>Last checked</dt>
              <dd className={styles.detailValue}>
                <time dateTime={state.data.timestamp}>{formatTimestamp(state.data.timestamp)}</time>
              </dd>
            </div>
          </dl>
        </>
      )}

      {!isLoading && state.viewStatus === "unreachable" && (
        <Alert variant="error" title="Unable to connect to backend">
          {state.errorMessage}
        </Alert>
      )}

      <div className={styles.actions}>
        <Button variant="secondary" onClick={onRefresh} disabled={isLoading}>
          {isLoading ? "Checking…" : "Refresh status"}
        </Button>
      </div>
    </Card>
  );
}
