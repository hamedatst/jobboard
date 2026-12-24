import { fetchCurrentUser } from '../api/authApi';
import { errorMessage } from '../api/httpClient';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { LoadingIndicator } from '../components/ui/LoadingIndicator';
import { Panel } from '../components/ui/Panel';
import { RetryAlert } from '../components/ui/RetryAlert';
import { ROLE_DESCRIPTIONS } from '../features/auth/roles';
import { useAuth } from '../features/auth/useAuth';
import { useAuthorizedResource } from '../features/auth/useAuthorizedResource';
import { useSignOut } from '../features/auth/useSignOut';
import { useFocusTarget } from '../hooks/useFocusTarget';
import type { User } from '../types/auth';
import { formatDateTime } from '../utils/dateFormat';
import { pageTitle } from '../utils/pageTitle';
import styles from './AccountPage.module.css';

/** The signed-in user's account, as returned by `GET /api/auth/me`. */
export function AccountPage() {
  const { session } = useAuth();
  // The route guard shows this page only with a session; a rejected token ends it.
  const account = useAuthorizedResource('account', ({ accessToken, signal }) =>
    fetchCurrentUser(accessToken ?? '', signal),
  );
  const [detailsHeading, focusDetails] = useFocusTarget<HTMLHeadingElement>();
  const signOut = useSignOut();
  const { state } = account;

  return (
    <div className={styles.page}>
      <title>{pageTitle('Your account')}</title>
      <PageHeader
        title="Your account"
        description="The account you’re signed in with in this browser."
      />

      <Panel title="Account details" headingRef={detailsHeading}>
        {state.status === 'loading' && <LoadingIndicator label="Loading your account…" />}
        {state.status === 'error' && (
          <RetryAlert
            title="We couldn’t load your account"
            message={errorMessage(state.error)}
            onRetry={() => {
              // The button disappears while loading; keep focus in the panel.
              focusDetails();
              account.retry();
            }}
          />
        )}
        {state.status === 'success' && (
          <AccountDetails user={state.data} expiresAt={session?.expiresAt} />
        )}
      </Panel>

      <Panel title="Sign out">
        <p className={styles.muted}>
          Signing out removes your session from this browser. You can sign in again at any time.
        </p>
        <Button variant="secondary" className={styles.signOut} onClick={signOut}>
          Sign out
        </Button>
      </Panel>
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
