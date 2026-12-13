import { Link } from "react-router-dom";
import styles from "./NotFoundPage.module.css";

export function NotFoundPage() {
  return (
    <section className={styles.card} aria-labelledby="not-found-title">
      <p className={styles.code}>404</p>
      <h1 id="not-found-title" className={styles.title}>
        Page not found
      </h1>
      <p className={styles.message}>
        The requested route does not exist on this JobBoard instance.
      </p>
      <Link className={styles.link} to="/">
        Return to home
      </Link>
    </section>
  );
}
