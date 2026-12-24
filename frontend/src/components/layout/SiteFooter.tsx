import { Link } from 'react-router';

import { STATUS_PATH } from '../../app/paths';
import styles from './SiteFooter.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p>© {new Date().getFullYear()} JobBoard · Connecting employers and job seekers</p>
        <Link to={STATUS_PATH} className={styles.link}>
          Platform status
        </Link>
      </div>
    </footer>
  );
}
