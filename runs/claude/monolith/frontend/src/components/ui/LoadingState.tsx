import { Spinner } from './Spinner';
import styles from './LoadingState.module.css';

/** A centred, announced loading message for content that is not available yet. */
export function LoadingState({ label }: { label: string }) {
  return (
    <div className={styles.loading} role="status">
      <Spinner className={styles.spinner} />
      <p>{label}</p>
    </div>
  );
}
