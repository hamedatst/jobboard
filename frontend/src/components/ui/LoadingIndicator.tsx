import styles from './LoadingIndicator.module.css';
import { Spinner } from './Spinner';

interface LoadingIndicatorProps {
  label: string;
}

/** Announces a pending operation to assistive technologies and shows it visually. */
export function LoadingIndicator({ label }: LoadingIndicatorProps) {
  return (
    <div className={styles.loading} role="status">
      <Spinner />
      <span>{label}</span>
    </div>
  );
}
