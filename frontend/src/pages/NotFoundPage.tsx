import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { usePageTitle } from "../hooks/usePageTitle";
import styles from "./NotFoundPage.module.css";

export function NotFoundPage() {
  usePageTitle("Page Not Found");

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
          <ButtonLink to="/">Browse published jobs</ButtonLink>
        </div>
      </Card>
    </div>
  );
}
