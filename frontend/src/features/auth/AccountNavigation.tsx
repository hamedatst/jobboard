import { NavLink } from 'react-router';
import { Button, ButtonLink } from '../../components/ui/Button';
import { LogOutIcon, UserIcon } from '../../components/ui/icons';
import { classNames } from '../../lib/classNames';
import { useAuth } from './useAuth';
import { useLogOut } from './useLogOut';
import styles from './AccountNavigation.module.css';

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  return classNames(styles.link, isActive && styles.active);
}

/** Header links for logging in and registering, or for the account and logging out. */
export function AccountNavigation() {
  const { state } = useAuth();
  const logOut = useLogOut();

  // Render nothing while a stored login is being checked, to avoid flashing "Log in".
  if (state.status === 'restoring') {
    return null;
  }

  return (
    <nav aria-label="Account" className={styles.nav}>
      {state.status === 'authenticated' ? (
        <>
          <NavLink to="/account" className={navLinkClassName}>
            <UserIcon className={styles.linkIcon} />
            My account
          </NavLink>
          <Button variant="secondary" icon={<LogOutIcon />} onClick={logOut}>
            Log out
          </Button>
        </>
      ) : (
        <>
          <NavLink to="/login" className={navLinkClassName}>
            Log in
          </NavLink>
          <ButtonLink to="/register">Create account</ButtonLink>
        </>
      )}
    </nav>
  );
}
