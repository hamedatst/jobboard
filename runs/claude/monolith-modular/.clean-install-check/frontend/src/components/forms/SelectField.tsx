import { useId, type ComponentPropsWithRef } from 'react';

import { classNames } from '../../utils/classNames';
import { FieldError } from './FieldError';
import styles from './Field.module.css';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps
  extends Omit<ComponentPropsWithRef<'select'>, 'id' | 'aria-invalid' | 'aria-describedby'> {
  label: string;
  options: readonly SelectOption[];
  hint?: string;
  error?: string;
}

/** Labelled drop-down list with optional hint and an announced validation error. */
export function SelectField({
  label,
  options,
  hint,
  error,
  className,
  ...selectProps
}: SelectFieldProps) {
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
      <div className={classNames(styles.control, styles.selectControl, error && styles.invalid)}>
        <select
          id={id}
          className={classNames(styles.input, styles.select)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...selectProps}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}
