import type { UserRole } from "../../types/auth";
import styles from "./RoleSelector.module.css";

export interface RoleSelectorProps {
  value: UserRole;
  onChange: (role: UserRole) => void;
  disabled?: boolean;
  error?: string | null;
}

const ROLE_OPTIONS: ReadonlyArray<{
  value: UserRole;
  title: string;
  description: string;
}> = [
  {
    value: "Candidate",
    title: "Candidate",
    description: "Browse published jobs, submit applications, and track your application status.",
  },
  {
    value: "Employer",
    title: "Employer",
    description: "Publish and manage your job postings, review applicants, and update statuses.",
  },
];

export function RoleSelector({ value, onChange, disabled = false, error }: RoleSelectorProps) {
  const errorId = error ? "role-selector-error" : undefined;

  return (
    <fieldset className={styles.fieldset} aria-describedby={errorId} disabled={disabled}>
      <legend className={styles.legend}>
        Account role
        <span className={styles.requiredMark} aria-hidden="true">
          *
        </span>
      </legend>

      <div className={styles.options}>
        {ROLE_OPTIONS.map((option) => {
          const isSelected = value === option.value;
          const optionId = `role-${option.value.toLowerCase()}`;
          return (
            <label
              key={option.value}
              htmlFor={optionId}
              className={`${styles.option} ${isSelected ? styles.optionSelected : ""}`}
            >
              <input
                id={optionId}
                type="radio"
                name="role"
                value={option.value}
                checked={isSelected}
                onChange={() => onChange(option.value)}
                className={styles.radio}
              />
              <span className={styles.optionBody}>
                <span className={styles.optionTitle}>{option.title}</span>
                <span className={styles.optionDescription}>{option.description}</span>
              </span>
            </label>
          );
        })}
      </div>

      {error && (
        <p id={errorId} role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </fieldset>
  );
}
