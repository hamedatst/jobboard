import { useLocation } from 'react-router';

import { LOGIN_PATH } from '../../app/paths';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { returnTo } from './redirects';
import styles from './SessionEndedNotice.module.css';
import { useAuth } from './useAuth';

/** Tells the user, on any page, that their session expired and they were signed out. */
export function SessionEndedNotice() {
  const { sessionEnd, acknowledgeSessionEnd } = useAuth();
  const location = useLocation();

  if (sessionEnd !== 'expired') {
    return null;
  }
  return (
    <div className={styles.notice}>
      <Alert tone="warning" title="Your session has ended">
        <p>For your security, you were signed out. Sign in again to continue.</p>
        <div className={styles.actions}>
          {location.pathname !== LOGIN_PATH && (
            // Brings the user back to this page after signing in.
            <ButtonLink to={LOGIN_PATH} state={returnTo(location)} size="small">
              Sign in again
            </ButtonLink>
          )}
          <Button variant="secondary" size="small" onClick={acknowledgeSessionEnd}>
            Dismiss
          </Button>
        </div>
      </Alert>
    </div>
  );
}
