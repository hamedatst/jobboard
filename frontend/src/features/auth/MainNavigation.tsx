import { NavLink } from 'react-router';
import { BriefcaseIcon, SearchIcon } from '../../components/ui/icons';
import { classNames } from '../../lib/classNames';
import { useSession } from './useSession';
import styles from './AccountNavigation.module.css';

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  return classNames(styles.link, isActive && styles.active);
}

/** Primary header links: job search for everyone, job management for employers. */
export function MainNavigation() {
  const session = useSession();

  return (
    <nav aria-label="Main" className={classNames(styles.nav, styles.main)}>
      <NavLink to="/jobs" end className={navLinkClassName}>
        <SearchIcon className={styles.linkIcon} />
        Find jobs
      </NavLink>
      {session?.user.role === 'Employer' ? (
        <NavLink to="/employer/jobs" className={navLinkClassName}>
          <BriefcaseIcon className={styles.linkIcon} />
          My jobs
        </NavLink>
      ) : null}
    </nav>
  );
}
