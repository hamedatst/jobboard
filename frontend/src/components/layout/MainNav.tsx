import { NavLink } from 'react-router';

import { EMPLOYER_JOBS_PATH, HOME_PATH, MY_APPLICATIONS_PATH } from '../../app/paths';
import { useAuth } from '../../features/auth/useAuth';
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
          <NavLink to={HOME_PATH} end className={linkClass}>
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
