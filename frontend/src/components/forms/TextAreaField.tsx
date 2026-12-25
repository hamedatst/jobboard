import type { ComponentPropsWithRef } from 'react';

import { classNames } from '../../utils/classNames';
import { formatNumber } from '../../utils/format';
import { countCharacters } from '../../utils/text';
import styles from './Field.module.css';
import { FieldFrame } from './FieldFrame';
import { useField } from './useField';

interface TextAreaFieldProps extends Omit<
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
  const { ids, controlProps } = useField(hint, error);
  const length = countCharacters(value);
  const counter = maxCharacters !== undefined && (
    <p className={classNames(styles.counter, length > maxCharacters && styles.counterOver)}>
      {formatNumber(length)} / {formatNumber(maxCharacters)}
      <span className="visually-hidden"> characters</span>
    </p>
  );

  return (
    <FieldFrame
      ids={ids}
      label={label}
      hint={hint}
      error={error}
      className={className}
      aside={counter || undefined}
    >
      <textarea
        value={value}
        className={classNames(styles.input, styles.textarea)}
        {...controlProps}
        {...textAreaProps}
      />
    </FieldFrame>
  );
}
