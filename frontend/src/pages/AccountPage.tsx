import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { LoadingIndicator } from '../components/ui/LoadingIndicator';
import { ROLE_DESCRIPTIONS } from '../features/auth/roles';
import { useAuth } from '../features/auth/useAuth';
import { useCurrentAccount } from '../features/auth/useCurrentAccount';
import { useSignOut } from '../features/auth/useSignOut';
import type { User } from '../types/auth';
import { formatDateTime } from '../utils/formatTime';
import { pageTitle } from '../utils/pageTitle';
import styles from './AccountPage.module.css';

/** The signed-in user's account, as returned by `GET /api/auth/me`. */
export function AccountPage() {
  const { session } = useAuth();
  const { state, retry } = useCurrentAccount();
  const signOut = useSignOut();

  return (
    <div className={styles.page}>
      <title>{pageTitle('Your account')}</title>
      <div className={styles.intro}>
        <h1 className={styles.title}>Your account</h1>
        <p className={styles.lead}>The account you’re signed in with in this browser.</p>
      </div>

      <section className={styles.card} aria-labelledby="account-details-title">
        <h2 id="account-details-title" className={styles.cardTitle}>
          Account details
        </h2>
        {state.status === 'loading' && <LoadingIndicator label="Loading your account…" />}
        {state.status === 'error' && (
          <Alert tone="error" title="We couldn’t load your account">
            <p>{state.message}</p>
            <Button variant="secondary" size="small" className={styles.retry} onClick={retry}>
              Try again
            </Button>
          </Alert>
        )}
        {state.status === 'success' && (
          <AccountDetails user={state.user} expiresAt={session?.expiresAt} />
        )}
      </section>

      <section className={styles.card} aria-labelledby="sign-out-title">
        <h2 id="sign-out-title" className={styles.cardTitle}>
          Sign out
        </h2>
        <p className={styles.muted}>
          Signing out removes your session from this browser. You can sign in again at any time.
        </p>
        <Button variant="secondary" className={styles.signOut} onClick={signOut}>
          Sign out
        </Button>
      </section>
    </div>
  );
}

function AccountDetails({ user, expiresAt }: { user: User; expiresAt: number | undefined }) {
  return (
    <dl className={styles.details}>
      <div className={styles.detail}>
        <dt>Email address</dt>
        <dd className={styles.email}>{user.email}</dd>
      </div>
      <div className={styles.detail}>
        <dt>Account type</dt>
        <dd>
          <span className={styles.role}>{user.role}</span>
          <span className={styles.muted}>{ROLE_DESCRIPTIONS[user.role]}</span>
        </dd>
      </div>
      {expiresAt !== undefined && (
        <div className={styles.detail}>
          <dt>Signed in until</dt>
          <dd>
            <time dateTime={new Date(expiresAt).toISOString()}>
              {formatDateTime(new Date(expiresAt))}
            </time>
            <span className={styles.muted}>After that, you’ll be asked to sign in again.</span>
          </dd>
        </div>
      )}
    </dl>
  );
}
