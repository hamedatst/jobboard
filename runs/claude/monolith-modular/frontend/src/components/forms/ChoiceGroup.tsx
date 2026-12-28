import { useId } from 'react';

import { classNames } from '../../utils/classNames';
import { FieldError } from './FieldError';
import styles from './Field.module.css';

export interface ChoiceOption<Value extends string> {
  value: Value;
  label: string;
  description: string;
}

interface ChoiceGroupProps<Value extends string> {
  legend: string;
  name: string;
  options: readonly ChoiceOption<Value>[];
  value: Value | null;
  onChange: (value: Value) => void;
  error?: string;
  required?: boolean;
}

/**
 * Radio buttons presented as selectable cards and grouped by a fieldset. Each
 * radio button is named by its label alone; the option's description and any
 * error are announced as its description. (`aria-invalid` is not supported on
 * radio buttons, so an invalid group is marked with `data-invalid` instead.)
 */
export function ChoiceGroup<Value extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  error,
  required = false,
}: ChoiceGroupProps<Value>) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <fieldset className={styles.fieldset} data-invalid={error ? true : undefined}>
      <legend className={styles.label}>{legend}</legend>
      <div className={styles.choices}>
        {options.map((option) => {
          const labelId = `${id}-${option.value}-label`;
          const descriptionId = `${id}-${option.value}-description`;
          return (
            <label
              key={option.value}
              className={classNames(styles.choice, error && styles.invalid)}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                required={required}
                aria-labelledby={labelId}
                aria-describedby={error ? `${descriptionId} ${errorId}` : descriptionId}
                className={styles.radio}
                onChange={() => {
                  onChange(option.value);
                }}
              />
              <span className={styles.choiceText}>
                <span id={labelId} className={styles.choiceLabel}>
                  {option.label}
                </span>
                <span id={descriptionId} className={styles.choiceDescription}>
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
