import { useState } from 'react';

import styles from './Field.module.css';
import { TextField, type TextFieldProps } from './TextField';

type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'trailing'>;

/**
 * Password input with a button to show or hide the typed characters. The
 * button's accessible name starts with its visible text ("Show password").
 */
export function PasswordField(props: PasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);
  const action = isVisible ? 'Hide' : 'Show';

  return (
    <TextField
      {...props}
      type={isVisible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          className={styles.toggle}
          aria-label={`${action} password`}
          onClick={() => {
            setIsVisible((visible) => !visible);
          }}
        >
          {action}
        </button>
      }
    />
  );
}
