import { useId, type ComponentPropsWithRef } from 'react';

import { classNames } from '../../utils/classNames';
import { formatNumber } from '../../utils/format';
import { countCharacters } from '../../utils/text';
import { FieldError } from './FieldError';
import styles from './Field.module.css';

interface TextAreaFieldProps
  extends Omit<
    ComponentPropsWithRef<'textarea'>,
    'id' | 'aria-invalid' | 'aria-describedby' | 'value' | 'maxLength'
  > {
  label: string;
  value: string;
  hint?: string;
  error?: string;
  /** Shows a character counter against this maximum (input is not cut off). */
  maxCharacters?: number;
}

/**
 * Labelled multi-line text input with optional hint, character counter and an
 * announced validation error.
 */
export function TextAreaField({
  label,
  value,
  hint,
  error,
  maxCharacters,
  className,
  ...textAreaProps
}: TextAreaFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  const length = countCharacters(value);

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
        <textarea
          id={id}
          value={value}
          className={classNames(styles.input, styles.textarea)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...textAreaProps}
        />
      </div>
      {(Boolean(error) || maxCharacters !== undefined) && (
        <div className={styles.below}>
          {error && <FieldError id={errorId}>{error}</FieldError>}
          {maxCharacters !== undefined && (
            <p
              className={classNames(styles.counter, length > maxCharacters && styles.counterOver)}
            >
              {formatNumber(length)} / {formatNumber(maxCharacters)}
              <span className="visually-hidden"> characters</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
