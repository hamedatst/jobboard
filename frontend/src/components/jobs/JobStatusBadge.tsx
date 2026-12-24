import type { JobStatus } from '../../types/job';
import { classNames } from '../../utils/classNames';
import styles from './JobStatusBadge.module.css';

interface JobStatusBadgeProps {
  status: JobStatus;
  className?: string;
}

/** The status of a job as a badge; the text carries the meaning, not the color. */
export function JobStatusBadge({ status, className }: JobStatusBadgeProps) {
  return (
    <span
      className={classNames(
        styles.badge,
        status === 'Published' ? styles.published : styles.closed,
        className,
      )}
    >
      <span className="visually-hidden">Status: </span>
      {status}
    </span>
  );
}
