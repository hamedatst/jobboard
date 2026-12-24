import { Alert } from './Alert';
import styles from './SaveFeedback.module.css';

interface SaveFeedbackProps {
  /** Why the last change failed, if it did. */
  error: string | null;
  /** Confirmation of the last saved change ('' for none). */
  message: string;
}

/**
 * The outcome of a change saved in place (e.g. a status): an error, or a confirmation in a
 * live region. The region stays in the document while empty so each new message is announced.
 */
export function SaveFeedback({ error, message }: SaveFeedbackProps) {
  return (
    <>
      {error && <Alert tone="error" title={error} />}
      <p role="status" className={styles.message}>
        {message}
      </p>
    </>
  );
}
