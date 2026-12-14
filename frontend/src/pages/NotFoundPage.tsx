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
            The page you requested does not exist. Return to the overview page to continue.
          </p>
          <Link to="/" className={styles.linkButton}>
            Return to overview
          </Link>
        </div>
      </Card>
    </div>
  );
}
