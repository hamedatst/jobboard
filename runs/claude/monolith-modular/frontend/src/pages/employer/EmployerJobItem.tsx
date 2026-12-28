import { useId } from 'react';
import { Link } from 'react-router';

import { jobApplicantsPath } from '../../applications/paths';
import { Alert } from '../../components/feedback/Alert';
import { JobFacts } from '../../components/jobs/JobFacts';
import { JobStatusBadge } from '../../components/jobs/JobStatusBadge';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { editJobPath, jobPath } from '../../jobs/paths';
import type { AppLocationState } from '../../navigation/locationState';
import type { Job } from '../../types/job';
import { formatDate, onDifferentDates } from '../../utils/format';
import styles from './EmployerJobItem.module.css';

interface EmployerJobItemProps {
  job: Job;
  /** The current page, to return to from the job's details. */
  returnTo: string;
  /** The status of this job is being changed. */
  isChangingStatus: boolean;
  /** Why the last status change of this job failed, if it did. */
  statusError?: string;
  onToggleStatus: (job: Job) => void;
}

/**
 * A job in the employer's dashboard, with its status and management actions:
 * reviewing applicants, editing, closing and reopening.
 */
export function EmployerJobItem({
  job,
  returnTo,
  isChangingStatus,
  statusError,
  onToggleStatus,
}: EmployerJobItemProps) {
  const titleId = useId();
  const isPublished = job.status === 'Published';
  const linkState: AppLocationState = { from: returnTo };
  const statusAction = isPublished
    ? { label: 'Close', busyLabel: 'Closing…' }
    : { label: 'Reopen', busyLabel: 'Reopening…' };

  return (
    <article className={styles.item} aria-labelledby={titleId}>
      <div className={styles.details}>
        <div className={styles.titleRow}>
          <h3 id={titleId} className={styles.title}>
            <Link to={jobPath(job.id)} state={linkState}>
              {job.title}
            </Link>
          </h3>
          <JobStatusBadge status={job.status} />
        </div>
        <p className={styles.company}>{job.companyName}</p>
        <JobFacts
          location={job.location}
          workMode={job.workMode}
          employmentType={job.employmentType}
        />
        <p className={styles.dates}>
          Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
          {onDifferentDates(job.createdAt, job.updatedAt) && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="visually-hidden">, </span>
              updated <time dateTime={job.updatedAt}>{formatDate(job.updatedAt)}</time>
            </>
          )}
        </p>
      </div>
      <div className={styles.actions}>
        <ButtonLink
          to={jobApplicantsPath(job.id)}
          variant="secondary"
          aria-label={`Applicants for ${job.title}`}
        >
          Applicants
        </ButtonLink>
        <ButtonLink to={editJobPath(job.id)} variant="secondary" aria-label={`Edit ${job.title}`}>
          Edit
        </ButtonLink>
        <Button
          variant="secondary"
          isLoading={isChangingStatus}
          aria-label={`${isChangingStatus ? statusAction.busyLabel : statusAction.label} ${job.title}`}
          onClick={() => {
            onToggleStatus(job);
          }}
        >
          {isChangingStatus ? statusAction.busyLabel : statusAction.label}
        </Button>
      </div>
      {statusError && (
        <Alert variant="error" className={styles.error}>
          {statusError}
        </Alert>
      )}
    </article>
  );
}
