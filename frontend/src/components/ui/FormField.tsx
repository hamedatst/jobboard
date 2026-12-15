import { useState, type InputHTMLAttributes } from "react";
import { FieldError } from "./FieldError";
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

      {error && errorId && <FieldError id={errorId} message={error} />}
    </div>
  );
}
