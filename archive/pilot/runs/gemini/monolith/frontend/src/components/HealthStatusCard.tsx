import ui from "../styles/ui.module.css";
import type { HealthViewState } from "../types/health";
import { FormattedTime } from "./FormattedTime";
import styles from "./HealthStatusCard.module.css";
import { StatusBadge, type StatusTone } from "./StatusBadge";
import { StatusBanner, type BannerTone } from "./StatusBanner";

interface HealthStatusCardProps {
  state: HealthViewState;
  onRefresh: () => void;
}

function getSummaryMeta(phase: HealthViewState["phase"]): {
  badgeTone: StatusTone;
  bannerTone: BannerTone;
  badgeLabel: string;
} {
  switch (phase) {
    case "healthy":
      return {
        badgeTone: "healthy",
        bannerTone: "success",
        badgeLabel: "Operational",
      };
    case "degraded":
      return {
        badgeTone: "degraded",
        bannerTone: "warning",
        badgeLabel: "Degraded",
      };
    case "error":
      return {
        badgeTone: "error",
        bannerTone: "error",
        badgeLabel: "Unreachable",
      };
    case "loading":
      return {
        badgeTone: "loading",
        bannerTone: "info",
        badgeLabel: "Checking",
      };
  }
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
      className={`${ui.card} ${styles.card}`}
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
        <StatusBadge tone={meta.badgeTone} label={meta.badgeLabel} />
      </div>

      <StatusBanner
        tone={meta.bannerTone}
        role={state.phase === "error" || state.phase === "degraded" ? "alert" : "status"}
      >
        {statusDescription}
      </StatusBanner>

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
            {state.lastCheckedAt ? <FormattedTime isoString={state.lastCheckedAt} /> : "Not yet verified"}
          </dd>
        </div>
      </dl>

      <div className={styles.actions}>
        <button
          type="button"
          className={ui.primaryButton}
          onClick={onRefresh}
          disabled={state.phase === "loading" || state.isRefreshing}
        >
          {state.phase === "loading" || state.isRefreshing ? "Checking status..." : "Refresh status"}
        </button>
      </div>
    </section>
  );
}
