import styles from './Spinner.module.css';

/** Decorative activity indicator; pair it with visible or announced text. */
export function Spinner() {
  return <span className={styles.spinner} aria-hidden="true" />;
}
