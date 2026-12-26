import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.text}>JobBoard Recruitment Platform</p>
        <p className={styles.text}>React, TypeScript, FastAPI, PostgreSQL</p>
      </div>
    </footer>
  );
}
