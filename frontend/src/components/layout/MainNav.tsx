import { NavLink } from 'react-router';

import { useAuth } from '../../features/auth/useAuth';
import { cx } from '../../utils/classNames';
import styles from './MainNav.module.css';

function linkClass({ isActive }: { isActive: boolean }): string {
  return cx(styles.link, isActive && styles.active);
}

/** Primary navigation; employers also get their job management dashboard. */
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
        {user?.role === 'Employer' && (
          <li>
            <NavLink to="/employer/jobs" className={linkClass}>
              My jobs
            </NavLink>
          </li>
        )}
      </ul>
    </nav>
  );
}
