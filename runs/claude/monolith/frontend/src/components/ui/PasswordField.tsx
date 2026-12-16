import { useState } from 'react';
import { classNames } from '../../lib/classNames';
import { FormField } from './FormField';
import { EyeIcon, EyeOffIcon } from './icons';
import type { TextFieldProps } from './TextField';
import styles from './FormField.module.css';

type PasswordFieldProps = Omit<TextFieldProps, 'type'>;

/** A password input with a toggle that reveals the typed characters. */
export function PasswordField({ label, hint, error, ...inputProps }: PasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <FormField label={label} hint={hint} error={error}>
      {(control) => (
        <div className={styles.inputGroup}>
          <input
            type={isVisible ? 'text' : 'password'}
            className={classNames(styles.input, error && styles.invalid)}
            autoCapitalize="none"
            spellCheck={false}
            {...inputProps}
            {...control}
          />
          <button
            type="button"
            className={styles.trailingButton}
            aria-pressed={isVisible}
            aria-controls={control.id}
            onClick={() => {
              setIsVisible((visible) => !visible);
            }}
          >
            {isVisible ? <EyeOffIcon /> : <EyeIcon />}
            <span className="visually-hidden">Show password</span>
          </button>
        </div>
      )}
    </FormField>
  );
}
