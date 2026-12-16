import { HeaderNav, HeaderNavLink } from '../../components/layout/HeaderNav';
import { Button, ButtonLink } from '../../components/ui/Button';
import { LogOutIcon, UserIcon } from '../../components/ui/icons';
import { useAuth } from './useAuth';
import { useLogOut } from './useLogOut';

/** Header links for logging in and registering, or for the account and logging out. */
export function AccountNavigation() {
  const { state } = useAuth();
  const logOut = useLogOut();

  // Render nothing while a stored login is being checked, to avoid flashing "Log in".
  if (state.status === 'restoring') {
    return null;
  }

  return (
    <HeaderNav label="Account" placement="end">
      {state.status === 'authenticated' ? (
        <>
          <HeaderNavLink to="/account" icon={<UserIcon />}>
            My account
          </HeaderNavLink>
          <Button variant="secondary" icon={<LogOutIcon />} onClick={logOut}>
            Log out
          </Button>
        </>
      ) : (
        <>
          <HeaderNavLink to="/login">Log in</HeaderNavLink>
          <ButtonLink to="/register">Create account</ButtonLink>
        </>
      )}
    </HeaderNav>
  );
}
