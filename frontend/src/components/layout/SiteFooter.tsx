import { Link } from 'react-router';

import styles from './SiteFooter.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p>© {new Date().getFullYear()} JobBoard · Connecting employers and job seekers</p>
        <Link to="/status" className={styles.link}>
          Platform status
        </Link>
      </div>
    </footer>
  );
}
