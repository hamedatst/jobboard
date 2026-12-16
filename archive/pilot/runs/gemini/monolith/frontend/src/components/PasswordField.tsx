import { useState } from "react";
import ui from "../styles/ui.module.css";
import styles from "./PasswordField.module.css";

interface PasswordFieldProps {
  id: string;
  name?: string;
  label?: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  hint?: string;
  value: string;
  onChange: (nextValue: string) => void;
  error: string | null;
  disabled?: boolean;
}

export function PasswordField({
  id,
  name = "password",
  label = "Password",
  autoComplete,
  minLength,
  hint,
  value,
  onChange,
  error,
  disabled = false,
}: PasswordFieldProps) {
  const [showPassword, setShowPassword] = useState(false);

  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.inputGroup}>
        <input
          id={id}
          name={name}
          type={showPassword ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          className={ui.input}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error !== null}
          aria-describedby={describedBy}
          disabled={disabled}
        />
        <button
          type="button"
          className={styles.toggleButton}
          onClick={() => setShowPassword((prev) => !prev)}
          aria-pressed={showPassword}
          aria-label={showPassword ? "Hide password" : "Show password"}
          disabled={disabled}
        >
          {showPassword ? "Hide" : "Show"}
        </button>
      </div>
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={ui.fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
