import { Link } from "react-router-dom";
import { HealthStatusCard } from "../components/HealthStatusCard";
import { useAuth } from "../hooks/useAuth";
import { useHealthStatus } from "../hooks/useHealthStatus";
import styles from "./HomePage.module.css";

export function HomePage() {
  const { phase, isRefreshing, data, errorMessage, lastCheckedAt, refresh } =
    useHealthStatus();
  const { status, user } = useAuth();

  return (
    <div className={styles.page}>
      <section className={styles.intro} aria-labelledby="platform-title">
        <p className={styles.eyebrow}>Recruitment Platform</p>
        <h1 id="platform-title" className={styles.title}>
          JobBoard Recruitment Platform
        </h1>
        <p className={styles.lead}>
          Connect employers publishing job opportunities with candidates searching for
          positions and tracking applications.
        </p>

        <div className={styles.ctaRow}>
          {status === "authenticated" && user !== null ? (
            <>
              <Link className={styles.primaryLink} to="/account">
                Go to account
              </Link>
              <span className={styles.signedInNote}>
                Signed in as <strong>{user.email}</strong> ({user.role})
              </span>
            </>
          ) : (
            <>
              <Link className={styles.primaryLink} to="/register">
                Create account
              </Link>
              <Link className={styles.secondaryLink} to="/login">
                Log in
              </Link>
            </>
          )}
        </div>
      </section>

      <HealthStatusCard
        state={{ phase, isRefreshing, data, errorMessage, lastCheckedAt }}
        onRefresh={refresh}
      />

      <section aria-labelledby="stack-heading">
        <h2 id="stack-heading" className="visually-hidden">
          System Components
        </h2>
        <div className={styles.stackGrid}>
          <article className={styles.stackCard}>
            <h3 className={styles.stackTitle}>Frontend Application</h3>
            <p className={styles.stackBody}>
              Single-page interface built with React and TypeScript, communicating with the
              backend over HTTP APIs.
            </p>
          </article>
          <article className={styles.stackCard}>
            <h3 className={styles.stackTitle}>FastAPI Monolith</h3>
            <p className={styles.stackBody}>
              Layered backend separating HTTP routes, application services, and data access
              repositories within one service.
            </p>
          </article>
          <article className={styles.stackCard}>
            <h3 className={styles.stackTitle}>PostgreSQL Persistence</h3>
            <p className={styles.stackBody}>
              Dedicated PostgreSQL database backed by a persistent Docker volume and repeatable
              Alembic migrations.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
