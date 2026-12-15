import type { TextareaHTMLAttributes } from "react";
import { FieldError } from "./FieldError";
import styles from "./FormField.module.css";

export interface TextAreaFieldProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  characterCount?: number;
  maxCharacters?: number;
}

export function TextAreaField({
  id,
  label,
  hint,
  error,
  required,
  characterCount,
  maxCharacters,
  className = "",
  ...textareaProps
}: TextAreaFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const textareaClasses = [styles.input, error ? styles.inputInvalid : "", className]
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

      <textarea
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={textareaClasses}
        {...textareaProps}
      />

      {(hint || (characterCount !== undefined && maxCharacters !== undefined)) && (
        <p id={hintId} className={styles.hint}>
          {hint}
          {hint && characterCount !== undefined && maxCharacters !== undefined ? " · " : ""}
          {characterCount !== undefined && maxCharacters !== undefined
            ? `${characterCount.toLocaleString()} / ${maxCharacters.toLocaleString()} characters`
            : ""}
        </p>
      )}

      {error && errorId && <FieldError id={errorId} message={error} />}
    </div>
  );
}
