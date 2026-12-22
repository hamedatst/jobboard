import { Link, useLocation } from 'react-router';

import { Alert } from '../../components/ui/Alert';
import styles from './SessionEndedNotice.module.css';
import { useAuth } from './useAuth';

/** Tells the user, on any page, that their session expired and they were signed out. */
export function SessionEndedNotice() {
  const { sessionEnd, acknowledgeSessionEnd } = useAuth();
  const { pathname } = useLocation();

  if (sessionEnd !== 'expired') {
    return null;
  }
  return (
    <div className={styles.notice}>
      <Alert tone="warning" title="Your session has ended">
        <p>For your security, you were signed out. Sign in again to continue.</p>
        <div className={styles.actions}>
          {pathname !== '/login' && <Link to="/login">Sign in again</Link>}
          <button type="button" className={styles.dismiss} onClick={acknowledgeSessionEnd}>
            Dismiss
          </button>
        </div>
      </Alert>
    </div>
  );
}
