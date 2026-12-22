import { Link } from 'react-router';

import { AccountNav } from '../../features/auth/AccountNav';
import { BriefcaseIcon } from '../ui/icons';
import styles from './SiteHeader.module.css';

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand}>
          <span className={styles.mark}>
            <BriefcaseIcon />
          </span>
          <span className={styles.brandName}>JobBoard</span>
        </Link>
        <AccountNav />
      </div>
    </header>
  );
}
