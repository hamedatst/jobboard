import { XCircleIcon } from '../ui/icons';
import styles from './Field.module.css';

interface FieldErrorProps {
  id: string | undefined;
  message: string | undefined;
}

/** Validation message linked to its control through `aria-describedby`. */
export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} className={styles.error}>
      <XCircleIcon className={styles.errorIcon} />
      <span>{message}</span>
    </p>
  );
}
