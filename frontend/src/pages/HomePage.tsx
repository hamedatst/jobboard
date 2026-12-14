import { Link } from "react-router-dom";
import { SystemStatusCard } from "../components/health/SystemStatusCard";
import { Card } from "../components/ui/Card";
import { useAuth } from "../hooks/useAuth";
import { useHealthStatus } from "../hooks/useHealthStatus";
import styles from "./HomePage.module.css";

export function HomePage() {
  const { state, refresh } = useHealthStatus();
  const { status: authStatus, user } = useAuth();

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="hero-heading">
        <span className={styles.eyebrow}>Recruitment platform</span>
        <h1 id="hero-heading" className={styles.title}>
          JobBoard Recruitment Platform
        </h1>
        <p className={styles.lead}>
          Connecting employers and job seekers through a layered monolithic FastAPI backend,
          persistent PostgreSQL database, and responsive React and TypeScript web interface.
        </p>

        <div className={styles.heroActions}>
          {authStatus === "authenticated" && user ? (
            <>
              <Link to="/account" className={styles.primaryLink}>
                View my account
              </Link>
              <span className={styles.signedInNote}>
                Signed in as <strong>{user.email}</strong> ({user.role})
              </span>
            </>
          ) : (
            <>
              <Link to="/register" className={styles.primaryLink}>
                Create an account
              </Link>
              <Link to="/login" className={styles.secondaryLink}>
                Log in
              </Link>
            </>
          )}
        </div>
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
