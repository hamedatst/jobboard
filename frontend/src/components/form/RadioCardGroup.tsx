import { type Ref, useId } from 'react';

import { cx } from '../../utils/classNames';
import styles from './Field.module.css';
import { FieldError } from './FieldError';

export interface RadioCardOption<T extends string> {
  value: T;
  label: string;
  description: string;
}

interface RadioCardGroupProps<T extends string> {
  legend: string;
  name: string;
  options: readonly RadioCardOption<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
  error?: string;
  /** Styles the legend differently, e.g. as a form section title. */
  legendClassName?: string;
  /** Receives the first radio button, e.g. to move focus to the group. */
  ref?: Ref<HTMLInputElement>;
}

/**
 * A group of native radio buttons presented as selectable cards. The whole card is clickable;
 * keyboard users move between options with the arrow keys as usual. An error is announced with
 * every option, since screen readers do not reliably read a fieldset's description.
 */
export function RadioCardGroup<T extends string>({
  legend,
  name,
  options,
  value,
  onValueChange,
  error,
  legendClassName,
  ref,
}: RadioCardGroupProps<T>) {
  const groupId = useId();
  const errorId = error ? `${groupId}-error` : undefined;

  return (
    <fieldset className={styles.fieldset} aria-describedby={errorId}>
      <legend className={cx(styles.label, legendClassName)}>{legend}</legend>
      <div className={styles.cards}>
        {options.map((option, index) => {
          const optionId = `${groupId}-${option.value}`;
          const isChecked = value === option.value;
          return (
            <div
              key={option.value}
              className={cx(styles.card, isChecked && styles.cardChecked, error && styles.invalid)}
            >
              <input
                ref={index === 0 ? ref : undefined}
                type="radio"
                id={optionId}
                name={name}
                value={option.value}
                checked={isChecked}
                onChange={() => {
                  onValueChange(option.value);
                }}
                className={styles.radio}
                aria-describedby={[`${optionId}-description`, errorId].filter(Boolean).join(' ')}
                required
              />
              <label htmlFor={optionId} className={styles.cardLabel}>
                {option.label}
              </label>
              <p id={`${optionId}-description`} className={styles.cardDescription}>
                {option.description}
              </p>
            </div>
          );
        })}
      </div>
      <FieldError id={errorId} message={error} />
    </fieldset>
  );
}
