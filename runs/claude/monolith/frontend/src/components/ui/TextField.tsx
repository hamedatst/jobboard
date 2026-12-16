import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import { FormField } from './FormField';
import styles from './FormField.module.css';

export type TextFieldProps = Omit<
  ComponentProps<'input'>,
  'id' | 'className' | 'aria-describedby' | 'aria-invalid'
> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};

/** A labelled single-line input with an optional hint and validation message. */
export function TextField({ label, hint, error, ...inputProps }: TextFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error}>
      {(control) => (
        <input
          className={classNames(styles.input, error && styles.invalid)}
          {...inputProps}
          {...control}
        />
      )}
    </FormField>
  );
}
