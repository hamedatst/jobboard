import type { Job } from '../../types/job';
import { classNames } from '../../utils/classNames';
import styles from './JobFacts.module.css';

type JobFactsProps = Pick<Job, 'location' | 'workMode' | 'employmentType'> & {
  className?: string;
};

const ICONS = {
  // Map pin.
  location:
    'M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM19.5 10.5c0 7.14-7.5 11.25-7.5 11.25S4.5 17.64 4.5 10.5a7.5 7.5 0 0 1 15 0Z',
  // Building.
  workMode:
    'M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.38c0-.62.5-1.12 1.13-1.12h3.75c.62 0 1.12.5 1.12 1.13V21',
  // Clock.
  employmentType: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
} as const;

function FactIcon({ path }: { path: string }) {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} />
    </svg>
  );
}

/** Location, work mode and employment type of a job, each named for screen readers. */
export function JobFacts({ location, workMode, employmentType, className }: JobFactsProps) {
  return (
    <ul className={classNames(styles.facts, className)}>
      <li className={styles.fact}>
        <FactIcon path={ICONS.location} />
        <span className="visually-hidden">Location: </span>
        <span className={styles.value}>{location}</span>
      </li>
      <li className={styles.fact}>
        <FactIcon path={ICONS.workMode} />
        <span className="visually-hidden">Work mode: </span>
        {workMode}
      </li>
      <li className={styles.fact}>
        <FactIcon path={ICONS.employmentType} />
        <span className="visually-hidden">Employment type: </span>
        {employmentType}
      </li>
    </ul>
  );
}
