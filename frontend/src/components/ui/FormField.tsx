import { useState, type InputHTMLAttributes } from "react";
import styles from "./FormField.module.css";

export interface FormFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  id: string;
  label: string;
  type?: "text" | "email" | "password" | "url";
  hint?: string;
  error?: string | null;
  allowPasswordToggle?: boolean;
}

export function FormField({
  id,
  label,
  type = "text",
  hint,
  error,
  required,
  allowPasswordToggle = false,
  className = "",
  ...inputProps
}: FormFieldProps) {
  const [showPassword, setShowPassword] = useState(false);

  const isPasswordToggleVisible = type === "password" && allowPasswordToggle;
  const resolvedType = isPasswordToggleVisible && showPassword ? "text" : type;

  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const inputClasses = [
    styles.input,
    isPasswordToggleVisible ? styles.inputWithToggle : "",
    error ? styles.inputInvalid : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && (
          <span className={styles.requiredMark} aria-hidden="true">
            *
          </span>
        )}
      </label>

      <div className={styles.inputWrapper}>
        <input
          id={id}
          type={resolvedType}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={inputClasses}
          {...inputProps}
        />

        {isPasswordToggleVisible && (
          <button
            type="button"
            className={styles.toggleButton}
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        )}
      </div>

      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} role="alert" className={styles.error}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className={styles.errorIcon}
          >
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 4.75V8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="8" cy="11" r="0.85" fill="currentColor" />
          </svg>
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
