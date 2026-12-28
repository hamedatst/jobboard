import { NavLink } from 'react-router';

import { MY_APPLICATIONS_PATH } from '../../applications/paths';
import { useAuth } from '../../auth/useAuth';
import { EMPLOYER_JOBS_PATH } from '../../jobs/paths';
import { JOB_SEARCH_PATH } from '../../jobs/searchParams';
import { classNames } from '../../utils/classNames';
import styles from './MainNav.module.css';

function linkClassName({ isActive }: { isActive: boolean }): string {
  return classNames(styles.link, isActive && styles.active);
}

/**
 * Primary navigation: the job search for everyone, the applications dashboard
 * for candidates and the job management dashboard for employers. The current
 * section is marked with `aria-current`.
 */
export function MainNav() {
  const { state } = useAuth();
  const role = state.status === 'authenticated' ? state.user.role : null;

  return (
    <nav aria-label="Main" className={styles.nav}>
      <ul className={styles.list}>
        <li>
          <NavLink to={JOB_SEARCH_PATH} className={linkClassName}>
            Find jobs
          </NavLink>
        </li>
        {role === 'Candidate' && (
          <li>
            <NavLink to={MY_APPLICATIONS_PATH} className={linkClassName}>
              My applications
            </NavLink>
          </li>
        )}
        {role === 'Employer' && (
          <li>
            <NavLink to={EMPLOYER_JOBS_PATH} className={linkClassName}>
              My jobs
            </NavLink>
          </li>
        )}
      </ul>
    </nav>
  );
}
