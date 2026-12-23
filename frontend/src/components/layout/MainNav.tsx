import { NavLink } from 'react-router';

import { MY_APPLICATIONS_PATH } from '../../features/applications/applicationNavigation';
import { useAuth } from '../../features/auth/useAuth';
import { EMPLOYER_JOBS_PATH } from '../../features/jobs/jobNavigation';
import { cx } from '../../utils/classNames';
import styles from './MainNav.module.css';

function linkClass({ isActive }: { isActive: boolean }): string {
  return cx(styles.link, isActive && styles.active);
}

/** Primary navigation, with the signed-in user's dashboard (applications or jobs). */
export function MainNav() {
  const { user } = useAuth();
  return (
    <nav aria-label="Main" className={styles.nav}>
      <ul className={styles.list}>
        <li>
          <NavLink to="/" end className={linkClass}>
            Find jobs
          </NavLink>
        </li>
        {user?.role === 'Candidate' && (
          <li>
            <NavLink to={MY_APPLICATIONS_PATH} className={linkClass}>
              My applications
            </NavLink>
          </li>
        )}
        {user?.role === 'Employer' && (
          <li>
            <NavLink to={EMPLOYER_JOBS_PATH} className={linkClass}>
              My jobs
            </NavLink>
          </li>
        )}
      </ul>
    </nav>
  );
}
