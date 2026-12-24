import { useId } from 'react';
import { Link } from 'react-router';

import { editJobPath, jobApplicantsPath, jobPath } from '../../app/paths';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { FormattedDate } from '../../components/ui/FormattedDate';
import { PencilIcon, UsersIcon } from '../../components/ui/icons';
import cardStyles from '../../styles/card.module.css';
import type { Job, JobStatus } from '../../types/jobs';
import { JobFacts } from './JobFacts';
import { JobStatusBadge } from './JobStatusBadge';
import { JobStatusControl } from './JobStatusControl';
import type { JobNavigationState } from './jobNavigation';

interface EmployerJobCardProps {
  job: Job;
  /** The dashboard URL, so the job pages can lead back to the same page of the list. */
  from: string;
  /** Saves a new status; rejects with an `ApiError` when the change fails. */
  onStatusChange: (job: Job, status: JobStatus) => Promise<void>;
}

/** One of the employer's jobs on the dashboard, with its status and management actions. */
export function EmployerJobCard({ job, from, onStatusChange }: EmployerJobCardProps) {
  const titleId = useId();
  const navigationState: JobNavigationState = { from };

  return (
    <article className={cardStyles.card} aria-labelledby={titleId}>
      <div className={cardStyles.header}>
        <div className={cardStyles.heading}>
          <h3 id={titleId} className={cardStyles.title}>
            <Link to={jobPath(job.id)} state={navigationState}>
              {job.title}
            </Link>
          </h3>
          <p className={cardStyles.subtitle}>{job.companyName}</p>
        </div>
        <JobStatusBadge status={job.status} />
      </div>
      <JobFacts job={job} />
      <p className={cardStyles.dates}>
        <span>
          Posted <FormattedDate value={job.createdAt} />
        </span>
        {job.updatedAt !== job.createdAt && (
          <span>
            Updated <FormattedDate value={job.updatedAt} />
          </span>
        )}
      </p>

      <JobStatusControl job={job} onStatusChange={onStatusChange}>
        <ButtonLink
          to={jobApplicantsPath(job.id)}
          state={navigationState}
          variant="secondary"
          size="small"
          aria-label={`Applicants for ${job.title}`}
        >
          <UsersIcon />
          Applicants
        </ButtonLink>
        <ButtonLink
          to={editJobPath(job.id)}
          state={navigationState}
          variant="secondary"
          size="small"
          aria-label={`Edit ${job.title}`}
        >
          <PencilIcon />
          Edit
        </ButtonLink>
      </JobStatusControl>
    </article>
  );
}
