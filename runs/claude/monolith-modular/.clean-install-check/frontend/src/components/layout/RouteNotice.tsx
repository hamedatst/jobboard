import { useState, type Ref } from 'react';
import { useLocation } from 'react-router';

import { readNotice } from '../../navigation/locationState';
import { Alert } from '../feedback/Alert';
import { Container } from './Container';
import styles from './RouteNotice.module.css';

interface RouteNoticeProps {
  /** Called after the notice is dismissed, e.g. to move focus elsewhere. */
  onDismiss: () => void;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Shows the one-off success message passed in the location state of the
 * current history entry (e.g. "You have been logged out.").
 */
export function RouteNotice({ onDismiss, ref }: RouteNoticeProps) {
  const location = useLocation();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const notice = readNotice(location.state);

  if (notice === undefined || dismissedKey === location.key) {
    return null;
  }

  return (
    <Container className={styles.wrapper}>
      <Alert
        ref={ref}
        variant="success"
        onDismiss={() => {
          setDismissedKey(location.key);
          onDismiss();
        }}
      >
        {notice}
      </Alert>
    </Container>
  );
}
