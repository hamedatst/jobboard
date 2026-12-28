import type { ReactNode } from 'react';

import { StatusIcon } from '../feedback/StatusIcon';
import styles from './Field.module.css';

interface FieldErrorProps {
  id: string;
  children: ReactNode;
}

/** Validation message linked to its control through `aria-describedby`. */
export function FieldError({ id, children }: FieldErrorProps) {
  return (
    <p id={id} className={styles.error}>
      <StatusIcon variant="error" className={styles.errorIcon} />
      <span>{children}</span>
    </p>
  );
}
