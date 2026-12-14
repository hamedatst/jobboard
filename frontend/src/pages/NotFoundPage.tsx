import { Link } from "react-router-dom";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import styles from "./NotFoundPage.module.css";

export function NotFoundPage() {
  useDocumentTitle("Page Not Found");

  return (
    <section className={`${ui.card} ${styles.card}`} aria-labelledby="not-found-title">
      <p className={styles.code}>404</p>
      <h1 id="not-found-title" className={styles.title}>
        Page not found
      </h1>
      <p className={styles.message}>
        The requested route does not exist on this JobBoard instance.
      </p>
      <div className={ui.actionsRow}>
        <Link className={ui.primaryButton} to="/">
          Return to home
        </Link>
      </div>
    </section>
  );
}
