import type { EmploymentType, WorkMode } from "../types/job";
import styles from "./JobMetaChips.module.css";

interface JobMetaChipsProps {
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
}

export function JobMetaChips({ location, workMode, employmentType }: JobMetaChipsProps) {
  return (
    <ul className={styles.list} aria-label="Job attributes">
      <li className={styles.chip}>
        <svg
          className={styles.icon}
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M8 14s4.5-4.1 4.5-7.75a4.5 4.5 0 10-9 0C3.5 9.9 8 14 8 14z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <circle cx="8" cy="6.25" r="1.5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        <span>{location}</span>
      </li>

      <li className={styles.chip}>
        <svg
          className={styles.icon}
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="2"
            y="3"
            width="12"
            height="8.5"
            rx="1.25"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path d="M5.5 13.5h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <span>{workMode}</span>
      </li>

      <li className={styles.chip}>
        <svg
          className={styles.icon}
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M8 4.75V8l2.25 1.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        <span>{employmentType}</span>
      </li>
    </ul>
  );
}
