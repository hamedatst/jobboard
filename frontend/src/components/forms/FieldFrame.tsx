import type { ReactNode } from 'react';

import { classNames } from '../../utils/classNames';
import { FieldError } from './FieldError';
import styles from './Field.module.css';
import type { FieldIds } from './useField';

interface FieldFrameProps {
  ids: FieldIds;
  label: string;
  hint?: string;
  error?: string;
  /** Shown below the control next to the error, e.g. a character counter. */
  aside?: ReactNode;
  /** Additional class of the frame around the control. */
  controlClassName?: string;
  className?: string;
  /** The control (and anything placed inside its frame, e.g. a toggle button). */
  children: ReactNode;
}

/**
 * Layout shared by the text, multi-line and drop-down fields: visible label,
 * optional hint, the framed control (red when invalid) and the error message.
 */
export function FieldFrame({
  ids,
  label,
  hint,
  error,
  aside,
  controlClassName,
  className,
  children,
}: FieldFrameProps) {
  return (
    <div className={classNames(styles.field, className)}>
      <label htmlFor={ids.control} className={styles.label}>
        {label}
      </label>
      {hint && (
        <p id={ids.hint} className={styles.hint}>
          {hint}
        </p>
      )}
      <div className={classNames(styles.control, controlClassName, error && styles.invalid)}>
        {children}
      </div>
      {(Boolean(error) || aside !== undefined) && (
        <div className={styles.below}>
          {error && <FieldError id={ids.error}>{error}</FieldError>}
          {aside}
        </div>
      )}
    </div>
  );
}
