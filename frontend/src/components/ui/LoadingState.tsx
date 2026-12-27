import styles from "./LoadingState.module.css";

interface LoadingStateProps {
  title: string;
  message: string;
}

export function LoadingState({ title, message }: LoadingStateProps) {
  return (
    <div className={styles.container} role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      <div className={styles.content}>
        <p className={styles.title}>{title}</p>
        <p className={styles.message}>{message}</p>
      </div>
    </div>
  );
}
