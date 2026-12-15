import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import { FormField } from './FormField';
import styles from './FormField.module.css';

export interface SelectOption {
  value: string;
  label: string;
}

type SelectFieldProps = Omit<
  ComponentProps<'select'>,
  'id' | 'className' | 'aria-describedby' | 'aria-invalid' | 'children'
> & {
  label: string;
  options: readonly SelectOption[];
  hint?: string | undefined;
  error?: string | undefined;
};

/** A labelled native drop-down list with an optional hint and validation message. */
export function SelectField({ label, options, hint, error, ...selectProps }: SelectFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error}>
      {(control) => (
        <select
          className={classNames(styles.input, styles.select, error && styles.invalid)}
          {...selectProps}
          {...control}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
}
