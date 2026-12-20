import styles from './SiteFooter.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p>© {new Date().getFullYear()} JobBoard · Connecting employers and job seekers</p>
      </div>
    </footer>
  );
}
