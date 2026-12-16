import { SystemStatusCard } from "../components/health/SystemStatusCard";
import { Card } from "../components/ui/Card";
import { useHealthStatus } from "../hooks/useHealthStatus";
import { usePageTitle } from "../hooks/usePageTitle";
import styles from "./SystemStatusPage.module.css";

export function SystemStatusPage() {
  usePageTitle("System Status");
  const { state, refresh } = useHealthStatus();

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="status-hero-heading">
        <span className={styles.eyebrow}>System status</span>
        <h1 id="status-hero-heading" className={styles.title}>
          JobBoard System Health
        </h1>
        <p className={styles.lead}>
          Verify live connectivity between the React frontend, layered monolithic FastAPI backend,
          and persistent PostgreSQL database.
        </p>
      </section>

      <div className={styles.grid}>
        <SystemStatusCard state={state} onRefresh={refresh} />

        <Card aria-labelledby="architecture-heading">
          <h2 id="architecture-heading" className={styles.sectionTitle}>
            Platform Components
          </h2>
          <ul className={styles.overviewList}>
            <li className={styles.overviewItem}>
              <span className={styles.itemTitle}>Frontend Application</span>
              <span className={styles.itemDescription}>
                React and TypeScript single-page application communicating with the backend over
                JSON HTTP APIs under <code>/api</code>.
              </span>
            </li>
            <li className={styles.overviewItem}>
              <span className={styles.itemTitle}>Layered Monolithic Backend</span>
              <span className={styles.itemDescription}>
                Single FastAPI application structured into distinct API, application service, and
                data access layers.
              </span>
            </li>
            <li className={styles.overviewItem}>
              <span className={styles.itemTitle}>Persistent PostgreSQL Storage</span>
              <span className={styles.itemDescription}>
                Managed relational schema with repeatable Alembic migrations and durable Docker
                volume storage.
              </span>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
