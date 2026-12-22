import { useState } from 'react';

import { cx } from '../../utils/classNames';
import { EyeIcon, EyeOffIcon } from '../ui/icons';
import styles from './Field.module.css';
import { FieldError } from './FieldError';
import type { TextFieldProps } from './TextField';
import { useFieldIds } from './useFieldIds';

type PasswordFieldProps = Omit<TextFieldProps, 'type'>;

/** Password input with a toggle that reveals the typed characters. */
export function PasswordField({
  label,
  value,
  onValueChange,
  hint,
  error,
  id,
  className,
  ref,
  ...inputProps
}: PasswordFieldProps) {
  const { inputId, hintId, errorId, describedBy } = useFieldIds(id, hint, error);
  const [isVisible, setIsVisible] = useState(false);
  const ToggleIcon = isVisible ? EyeOffIcon : EyeIcon;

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
      <div className={styles.control}>
        <input
          {...inputProps}
          ref={ref}
          id={inputId}
          type={isVisible ? 'text' : 'password'}
          value={value}
          onChange={(event) => {
            onValueChange(event.target.value);
          }}
          className={cx(styles.input, styles.inputWithAction, error && styles.invalid)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoCapitalize="none"
          spellCheck={false}
        />
        {/* The accessible name stays constant; aria-pressed conveys whether text is shown. */}
        <button
          type="button"
          className={styles.inputAction}
          aria-label="Show password"
          aria-pressed={isVisible}
          aria-controls={inputId}
          onClick={() => {
            setIsVisible((visible) => !visible);
          }}
        >
          <ToggleIcon />
          <span aria-hidden="true">Show</span>
        </button>
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}
