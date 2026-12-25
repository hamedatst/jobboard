import type { ComponentPropsWithRef, ReactNode } from 'react';

import styles from './Field.module.css';
import { FieldFrame } from './FieldFrame';
import { useField } from './useField';

export interface TextFieldProps extends Omit<
  ComponentPropsWithRef<'input'>,
  'id' | 'aria-invalid' | 'aria-describedby'
> {
  label: string;
  /** Guidance shown below the label and announced with the input. */
  hint?: string;
  error?: string;
  /** Control rendered inside the input frame, e.g. a visibility toggle. */
  trailing?: ReactNode;
}

/** Labelled input with optional hint and an announced validation error. */
export function TextField({
  label,
  hint,
  error,
  trailing,
  className,
  ...inputProps
}: TextFieldProps) {
  const { ids, controlProps } = useField(hint, error);
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error} className={className}>
      <input className={styles.input} {...controlProps} {...inputProps} />
      {trailing}
    </FieldFrame>
  );
}
