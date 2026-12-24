import { Link } from 'react-router';

import { ACCOUNT_PATH, LOGIN_PATH, REGISTER_PATH } from '../../app/paths';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { UserIcon } from '../../components/ui/icons';
import styles from './AccountNav.module.css';
import { useAuth } from './useAuth';
import { useSignOut } from './useSignOut';

/** Header navigation: sign-in links for guests; the account and sign-out for users. */
export function AccountNav() {
  const { user } = useAuth();
  const signOut = useSignOut();

  return (
    <nav aria-label="Account" className={styles.nav}>
      {user ? (
        <>
          {/* An explicit name: adjacent inline elements would otherwise run together. */}
          <Link
            to={ACCOUNT_PATH}
            className={styles.account}
            aria-label={`Your account: ${user.email}, ${user.role}`}
          >
            <UserIcon className={styles.icon} />
            <span className={styles.email}>{user.email}</span>
            <span className={styles.role}>{user.role}</span>
          </Link>
          <Button variant="secondary" size="small" onClick={signOut}>
            Sign out
          </Button>
        </>
      ) : (
        <>
          <ButtonLink to={LOGIN_PATH} variant="secondary" size="small">
            Sign in
          </ButtonLink>
          <ButtonLink to={REGISTER_PATH} size="small">
            Create account
          </ButtonLink>
        </>
      )}
    </nav>
  );
}
