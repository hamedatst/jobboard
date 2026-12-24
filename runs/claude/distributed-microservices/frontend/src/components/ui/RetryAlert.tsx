import { Alert } from './Alert';
import { Button } from './Button';
import styles from './RetryAlert.module.css';

interface RetryAlertProps {
  title: string;
  message: string;
  onRetry: () => void;
}

/** Error message for content that failed to load, with a "Try again" action. */
export function RetryAlert({ title, message, onRetry }: RetryAlertProps) {
  return (
    <Alert tone="error" title={title}>
      <p>{message}</p>
      <Button variant="secondary" size="small" className={styles.retry} onClick={onRetry}>
        Try again
      </Button>
    </Alert>
  );
}
