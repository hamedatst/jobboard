import { useId } from 'react';
import { useLocation } from 'react-router';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { BriefcaseIcon, LogOutIcon, UserIcon } from '../components/ui/icons';
import { PageHeader } from '../components/ui/PageHeader';
import { readAccountPageState } from '../features/auth/navigationState';
import { ROLE_DESCRIPTIONS } from '../features/auth/roles';
import { useAuth } from '../features/auth/useAuth';
import { useLogOut } from '../features/auth/useLogOut';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import styles from './AccountPage.module.css';

const expiryFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Shows the logged-in account, loaded from `GET /api/auth/me`. Rendered inside `RequireAuth`. */
export function AccountPage() {
  useDocumentTitle('My account');
  const { state } = useAuth();
  const logOut = useLogOut();
  const location = useLocation();
  const headingId = useId();
  const { welcome } = readAccountPageState(location.state);

  if (state.status !== 'authenticated') {
    return null;
  }
  const { user, session } = state;
  const role = ROLE_DESCRIPTIONS[user.role];
  const RoleIcon = user.role === 'Employer' ? BriefcaseIcon : UserIcon;
  const expiresAt = new Date(session.expiresAt);

  return (
    <div className={styles.page}>
      <PageHeader title="My account" description="The account you are logged in with." />

      {welcome ? (
        <Alert tone="success" title="Welcome to JobBoard!" role="status">
          <p>Your account has been created and you are now logged in.</p>
        </Alert>
      ) : null}

      <Card aria-labelledby={headingId} className={styles.card}>
        <h2 id={headingId} className={styles.cardTitle}>
          Account details
        </h2>
        <dl className={styles.details}>
          <div className={styles.detail}>
            <dt className={styles.term}>Email address</dt>
            <dd className={styles.value}>{user.email}</dd>
          </div>
          <div className={styles.detail}>
            <dt className={styles.term}>Account type</dt>
            <dd className={styles.value}>
              <span className={styles.role}>
                <RoleIcon className={styles.roleIcon} />
                {role.label}
              </span>
              <span className={styles.note}>{role.summary}</span>
            </dd>
          </div>
          <div className={styles.detail}>
            <dt className={styles.term}>Login expires</dt>
            <dd className={styles.value}>
              <time dateTime={expiresAt.toISOString()}>{expiryFormat.format(expiresAt)}</time>
              <span className={styles.note}>
                After this time you will be asked to log in again.
              </span>
            </dd>
          </div>
        </dl>
        <div className={styles.actions}>
          <p className={styles.note}>Logging out removes your login from this browser.</p>
          <Button variant="secondary" icon={<LogOutIcon />} onClick={logOut}>
            Log out
          </Button>
        </div>
      </Card>
    </div>
  );
}
