import { useLocation, useNavigate } from 'react-router';

import { LOGGED_OUT_NOTICE } from '../../auth/messages';
import { useAuth } from '../../auth/useAuth';
import {
  forwardedReturnState,
  returnStateFor,
  type AppLocationState,
} from '../../navigation/locationState';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import styles from './AccountNav.module.css';

const AUTH_PAGES = new Set(['/login', '/register']);

/**
 * Account area of the header: links to log in or register for guests, and the
 * signed-in account (email and role) with a logout button otherwise.
 */
export function AccountNav() {
  const { state, logOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Avoid flashing guest links while a stored session is being checked.
  if (state.status === 'restoring') {
    return null;
  }

  if (state.status === 'anonymous') {
    // Return to the current page after logging in, together with where it was
    // opened from; keep the original target when switching between the login
    // and registration pages.
    const linkState = AUTH_PAGES.has(location.pathname)
      ? forwardedReturnState(location.state)
      : returnStateFor(location);
    return (
      <nav aria-label="Account" className={styles.nav}>
        <ButtonLink to="/login" state={linkState} variant="secondary" className={styles.action}>
          Log in
        </ButtonLink>
        <ButtonLink to="/register" state={linkState} className={styles.action}>
          Create account
        </ButtonLink>
      </nav>
    );
  }

  async function handleLogOut() {
    // Leave the current (possibly protected) page first, so that the logout
    // does not trigger a redirect to the login page.
    const nextState: AppLocationState = { notice: LOGGED_OUT_NOTICE };
    await navigate('/', { state: nextState });
    logOut();
  }

  const { user } = state;
  return (
    <nav aria-label="Account" className={styles.nav}>
      <p className={styles.identity}>
        <span className="visually-hidden">Signed in as </span>
        <span className={styles.email} title={user.email}>
          {user.email}
        </span>
        <span className="visually-hidden">, </span>
        <span className={styles.role}>{user.role}</span>
      </p>
      <Button
        variant="secondary"
        className={styles.action}
        onClick={() => {
          void handleLogOut();
        }}
      >
        Log out
      </Button>
    </nav>
  );
}
