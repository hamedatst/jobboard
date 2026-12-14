import type { HealthViewState } from "../types/health";
import { StatusBadge, type StatusTone } from "./StatusBadge";
import styles from "./HealthStatusCard.module.css";

interface HealthStatusCardProps {
  state: HealthViewState;
  onRefresh: () => void;
}

function getSummaryMeta(phase: HealthViewState["phase"]): {
  tone: StatusTone;
  badgeLabel: string;
  alertClass: string;
} {
  switch (phase) {
    case "healthy":
      return {
        tone: "healthy",
        badgeLabel: "Operational",
        alertClass: styles.alertHealthy ?? "",
      };
    case "degraded":
      return {
        tone: "degraded",
        badgeLabel: "Degraded",
        alertClass: styles.alertDegraded ?? "",
      };
    case "error":
      return {
        tone: "error",
        badgeLabel: "Unreachable",
        alertClass: styles.alertError ?? "",
      };
    case "loading":
      return {
        tone: "loading",
        badgeLabel: "Checking",
        alertClass: styles.alertLoading ?? "",
      };
  }
}

function formatTimestamp(isoTimestamp: string | null): string {
  if (!isoTimestamp) {
    return "Not yet verified";
  }
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

export function HealthStatusCard({ state, onRefresh }: HealthStatusCardProps) {
  const meta = getSummaryMeta(state.phase);
  const backendAvailable = state.phase === "healthy" || state.phase === "degraded";
  const databaseAvailable = state.data?.database === "available";

  let statusDescription = "Checking backend API and PostgreSQL database connectivity...";
  if (state.phase === "healthy") {
    statusDescription =
      "Backend API and persistent PostgreSQL database are connected and responding normally.";
  } else if (state.phase === "degraded") {
    statusDescription =
      state.errorMessage ??
      "The backend API is reachable, but PostgreSQL is currently unavailable.";
  } else if (state.phase === "error") {
    statusDescription =
      state.errorMessage ?? "Unable to reach the backend API.";
  }

  return (
    <section
      className={styles.card}
      aria-labelledby="system-health-heading"
      aria-busy={state.phase === "loading" || state.isRefreshing}
    >
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h2 id="system-health-heading" className={styles.heading}>
            Platform Readiness
          </h2>
          <p className={styles.subheading}>
            Live status reported by <code className={styles.mono}>GET /api/health</code>
          </p>
        </div>
        <StatusBadge tone={meta.tone} label={meta.badgeLabel} />
      </div>

      <div
        className={`${styles.alert} ${meta.alertClass}`}
        role={state.phase === "error" || state.phase === "degraded" ? "alert" : "status"}
        aria-live="polite"
      >
        {statusDescription}
      </div>

      <dl className={styles.details}>
        <div className={styles.row}>
          <dt className={styles.term}>Backend API</dt>
          <dd className={styles.value}>
            {state.phase === "loading" ? (
              <StatusBadge tone="loading" label="Checking" />
            ) : backendAvailable ? (
              <StatusBadge tone="healthy" label="Available" />
            ) : (
              <StatusBadge tone="error" label="Unavailable" />
            )}
          </dd>
        </div>

        <div className={styles.row}>
          <dt className={styles.term}>PostgreSQL Database</dt>
          <dd className={styles.value}>
            {state.phase === "loading" ? (
              <StatusBadge tone="loading" label="Checking" />
            ) : databaseAvailable ? (
              <StatusBadge tone="healthy" label="Available" />
            ) : state.phase === "degraded" ? (
              <StatusBadge tone="degraded" label="Unavailable" />
            ) : (
              <StatusBadge tone="error" label="Unknown" />
            )}
          </dd>
        </div>

        <div className={styles.row}>
          <dt className={styles.term}>Service Identifier</dt>
          <dd className={`${styles.value} ${styles.mono}`}>
            {state.data?.service ?? "jobboard-backend"}
          </dd>
        </div>

        <div className={styles.row}>
          <dt className={styles.term}>Last Checked</dt>
          <dd className={styles.value}>
            {state.lastCheckedAt ? (
              <time dateTime={state.lastCheckedAt}>{formatTimestamp(state.lastCheckedAt)}</time>
            ) : (
              "Not yet verified"
            )}
          </dd>
        </div>
      </dl>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.button}
          onClick={onRefresh}
          disabled={state.phase === "loading" || state.isRefreshing}
        >
          {state.phase === "loading" || state.isRefreshing ? "Checking status..." : "Refresh status"}
        </button>
      </div>
    </section>
  );
}
