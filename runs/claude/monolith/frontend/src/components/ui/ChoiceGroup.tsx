import { useId, type ReactNode } from 'react';
import { FieldError } from './FormField';
import styles from './ChoiceGroup.module.css';

export interface Choice<Value extends string> {
  value: Value;
  label: string;
  description: string;
  /** Decorative icon shown next to the label. */
  icon?: ReactNode;
}

interface ChoiceGroupProps<Value extends string> {
  legend: string;
  name: string;
  choices: readonly Choice<Value>[];
  /** The selected value, or `''` when nothing is selected yet. */
  value: Value | '';
  onChange: (value: Value) => void;
  error?: string | undefined;
}

/** A group of radio buttons presented as selectable cards with a short description each. */
export function ChoiceGroup<Value extends string>({
  legend,
  name,
  choices,
  value,
  onChange,
  error,
}: ChoiceGroupProps<Value>) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <fieldset className={styles.group} aria-describedby={error ? errorId : undefined}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.choices}>
        {choices.map((choice) => {
          const inputId = `${id}-${choice.value}`;
          return (
            <label
              key={choice.value}
              htmlFor={inputId}
              className={styles.choice}
              data-invalid={error ? true : undefined}
            >
              <input
                id={inputId}
                type="radio"
                name={name}
                value={choice.value}
                checked={value === choice.value}
                onChange={() => {
                  onChange(choice.value);
                }}
                aria-labelledby={`${inputId}-label`}
                aria-describedby={
                  error ? `${inputId}-description ${errorId}` : `${inputId}-description`
                }
                className={styles.radio}
              />
              <span className={styles.text}>
                <span id={`${inputId}-label`} className={styles.label}>
                  {choice.icon}
                  {choice.label}
                </span>
                <span id={`${inputId}-description`} className={styles.description}>
                  {choice.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error ? <FieldError id={errorId} message={error} /> : null}
    </fieldset>
  );
}
