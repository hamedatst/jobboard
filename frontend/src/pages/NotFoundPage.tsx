import { Link } from "react-router-dom";
import { Card } from "../components/ui/Card";
import styles from "./NotFoundPage.module.css";

export function NotFoundPage() {
  return (
    <div className={styles.container}>
      <Card aria-labelledby="not-found-heading">
        <div className={styles.content}>
          <span className={styles.code}>Error 404</span>
          <h1 id="not-found-heading" className={styles.title}>
            Page not found
          </h1>
          <p className={styles.message}>
            The page you requested does not exist. Return to the job listings to continue.
          </p>
          <Link to="/" className={styles.linkButton}>
            Browse published jobs
          </Link>
        </div>
      </Card>
    </div>
  );
}
