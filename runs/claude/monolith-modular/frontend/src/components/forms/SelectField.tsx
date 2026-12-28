import type { ComponentPropsWithRef } from 'react';

import { classNames } from '../../utils/classNames';
import styles from './Field.module.css';
import { FieldFrame } from './FieldFrame';
import { useField } from './useField';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps extends Omit<
  ComponentPropsWithRef<'select'>,
  'id' | 'aria-invalid' | 'aria-describedby'
> {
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
  const { ids, controlProps } = useField(hint, error);
  return (
    <FieldFrame
      ids={ids}
      label={label}
      hint={hint}
      error={error}
      className={className}
      controlClassName={styles.selectControl}
    >
      <select
        className={classNames(styles.input, styles.select)}
        {...controlProps}
        {...selectProps}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}
