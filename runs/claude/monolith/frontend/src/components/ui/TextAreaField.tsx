import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import { FormField } from './FormField';
import styles from './FormField.module.css';

type TextAreaFieldProps = Omit<
  ComponentProps<'textarea'>,
  'id' | 'className' | 'aria-describedby' | 'aria-invalid'
> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};

/** A labelled multi-line input with an optional hint and validation message. */
export function TextAreaField({ label, hint, error, ...textAreaProps }: TextAreaFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error}>
      {(control) => (
        <textarea
          className={classNames(styles.input, styles.textArea, error && styles.invalid)}
          {...textAreaProps}
          {...control}
        />
      )}
    </FormField>
  );
}
