import type { InputHTMLAttributes, Ref } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Field.module.css';
import { FieldError } from './FieldError';
import { useFieldIds } from './useFieldIds';

export interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'children'
> {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Guidance shown between the label and the control. */
  hint?: string;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

/** Labelled text input with an optional hint and an accessible error message. */
export function TextField({
  label,
  value,
  onValueChange,
  hint,
  error,
  id,
  className,
  ref,
  ...inputProps
}: TextFieldProps) {
  const { inputId, hintId, errorId, describedBy } = useFieldIds(id, hint, error);
  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      <input
        {...inputProps}
        ref={ref}
        id={inputId}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
        }}
        className={cx(styles.input, error && styles.invalid)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      <FieldError id={errorId} message={error} />
    </div>
  );
}
