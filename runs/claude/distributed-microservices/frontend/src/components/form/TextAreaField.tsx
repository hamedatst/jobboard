import type { Ref, TextareaHTMLAttributes } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Field.module.css';
import { FieldError } from './FieldError';
import { useFieldIds } from './useFieldIds';

interface TextAreaFieldProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange' | 'children' | 'maxLength'
> {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  hint?: string;
  error?: string;
  /** Shows a character counter against this limit (input beyond it is still accepted). */
  characterLimit?: number;
  ref?: Ref<HTMLTextAreaElement>;
}

// Pinned to English like every other message, so the counter reads "5,000" in any browser locale.
const numberFormat = new Intl.NumberFormat('en');

/**
 * Labelled multi-line input with an optional hint, character counter and accessible error.
 * Characters are counted as the API counts them (Unicode code points).
 */
export function TextAreaField({
  label,
  value,
  onValueChange,
  hint,
  error,
  characterLimit,
  id,
  className,
  ref,
  ...textAreaProps
}: TextAreaFieldProps) {
  const { inputId, hintId, errorId, describedBy } = useFieldIds(id, hint, error);
  const counterId = `${inputId}-counter`;
  const length = Array.from(value).length;
  const isOverLimit = characterLimit !== undefined && length > characterLimit;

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
      <textarea
        {...textAreaProps}
        ref={ref}
        id={inputId}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
        }}
        className={cx(styles.input, styles.textarea, error && styles.invalid)}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [describedBy, characterLimit !== undefined && counterId].filter(Boolean).join(' ') ||
          undefined
        }
      />
      {characterLimit !== undefined && (
        <p id={counterId} className={cx(styles.counter, isOverLimit && styles.counterOver)}>
          {numberFormat.format(length)} / {numberFormat.format(characterLimit)} characters
          {isOverLimit && ' (too long)'}
        </p>
      )}
      <FieldError id={errorId} message={error} />
    </div>
  );
}
