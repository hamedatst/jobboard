import type { Ref, SelectHTMLAttributes } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Field.module.css';
import { FieldError } from './FieldError';
import { useFieldIds } from './useFieldIds';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectFieldProps<T extends string> extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'value' | 'onChange' | 'children'
> {
  label: string;
  options: readonly SelectOption<T>[];
  /** `''` selects the placeholder option. */
  value: T | '';
  onValueChange: (value: T | '') => void;
  /** Text of the empty first option, e.g. "Any work mode". */
  placeholder: string;
  hint?: string;
  error?: string;
  ref?: Ref<HTMLSelectElement>;
}

/** Labelled native select with an empty first option, a hint and an accessible error. */
export function SelectField<T extends string>({
  label,
  options,
  value,
  onValueChange,
  placeholder,
  hint,
  error,
  id,
  className,
  ref,
  ...selectProps
}: SelectFieldProps<T>) {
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
      <select
        {...selectProps}
        ref={ref}
        id={inputId}
        value={value}
        onChange={(event) => {
          const selected = options.find((option) => option.value === event.target.value);
          onValueChange(selected ? selected.value : '');
        }}
        className={cx(styles.input, styles.select, error && styles.invalid)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError id={errorId} message={error} />
    </div>
  );
}
