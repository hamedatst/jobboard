import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';

import { classNames } from '../../utils/classNames';
import { FieldError } from './FieldError';
import styles from './Field.module.css';

export interface TextFieldProps
  extends Omit<ComponentPropsWithRef<'input'>, 'id' | 'aria-invalid' | 'aria-describedby'> {
  label: string;
  /** Guidance shown below the label and announced with the input. */
  hint?: string;
  error?: string;
  /** Control rendered inside the input frame, e.g. a visibility toggle. */
  trailing?: ReactNode;
}

/** Labelled input with optional hint and an announced validation error. */
export function TextField({ label, hint, error, trailing, className, ...inputProps }: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={classNames(styles.field, className)}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      <div className={classNames(styles.control, error && styles.invalid)}>
        <input
          id={id}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...inputProps}
        />
        {trailing}
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}
