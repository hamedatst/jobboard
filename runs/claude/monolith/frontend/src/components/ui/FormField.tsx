import { useId, type ReactNode } from 'react';
import { XCircleIcon } from './icons';
import styles from './FormField.module.css';

/** Attributes that associate a form control with its label, hint, and error message. */
export interface FieldControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

interface FormFieldProps {
  label: string;
  /** Guidance shown before the control, e.g. format or length rules. */
  hint?: string | undefined;
  /** Validation message; marks the control as invalid while present. */
  error?: string | undefined;
  /** Renders the control, spreading the given attributes onto it. */
  children: (control: FieldControlProps) => ReactNode;
}

export function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className={styles.error}>
      <XCircleIcon className={styles.errorIcon} />
      {message}
    </p>
  );
}

/** Lays out a labelled form control with an optional hint and validation message. */
export function FormField({ label, hint, error, children }: FormFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {error ? <FieldError id={errorId} message={error} /> : null}
    </div>
  );
}
