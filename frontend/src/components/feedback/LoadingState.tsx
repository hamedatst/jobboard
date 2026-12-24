import { Container } from '../layout/Container';
import { Spinner } from '../ui/Spinner';
import styles from './LoadingState.module.css';

interface LoadingStateProps {
  label: string;
}

/** Announced, visible placeholder while content is loading. */
export function LoadingState({ label }: LoadingStateProps) {
  return (
    <Container className={styles.wrapper}>
      <p role="status" className={styles.status}>
        <Spinner />
        <span>{label}</span>
      </p>
    </Container>
  );
}
