import { Alert } from './Alert';
import styles from './ActionMessage.module.css';

interface ActionMessageProps {
  /** The confirmation of the last action, if any. */
  message: string | null;
}

/**
 * A persistent, polite live region above a list: a confirmation placed in it
 * (e.g. "Job closed.") is announced without moving the focus.
 */
export function ActionMessage({ message }: ActionMessageProps) {
  return (
    <div aria-live="polite" className={styles.region}>
      {message && (
        <Alert variant="success" announce={false}>
          {message}
        </Alert>
      )}
    </div>
  );
}
