import { Link } from 'react-router';
import { Button, ButtonLink } from '../../components/ui/Button';
import { PencilIcon, UsersIcon } from '../../components/ui/icons';
import { ItemCard } from '../../components/ui/ListSection';
import { Spinner } from '../../components/ui/Spinner';
import { formatDate } from '../../lib/format';
import type { Job } from '../../types/jobs';
import { JobFacts } from './JobFacts';
import { JobStatusBadge } from './JobStatusBadge';
import styles from './EmployerJobCard.module.css';

interface EmployerJobCardProps {
  job: Job;
  /** True while this job's status change is being saved; the button stays focusable. */
  isUpdating: boolean;
  onToggleStatus: (job: Job) => void;
}

/** One of the employer's jobs on the dashboard, with its applicants, edit, and close actions. */
export function EmployerJobCard({ job, isUpdating, onToggleStatus }: EmployerJobCardProps) {
  const isPublished = job.status === 'Published';
  const busyLabel = isPublished ? 'Closing…' : 'Reopening…';
  const toggleLabel = isUpdating ? busyLabel : isPublished ? 'Close job' : 'Reopen job';
  const jobPath = `/employer/jobs/${String(job.id)}`;

  return (
    <ItemCard className={styles.card}>
      <div className={styles.main}>
        <div className={styles.heading}>
          <h3 className={styles.title}>
            <Link to={`/jobs/${String(job.id)}`}>{job.title}</Link>
          </h3>
          <JobStatusBadge status={job.status} />
        </div>
        <p className={styles.company}>{job.companyName}</p>
        <JobFacts job={job} />
        <p className={styles.posted}>
          Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
        </p>
      </div>
      <div className={styles.actions}>
        <ButtonLink
          to={`${jobPath}/applications`}
          icon={<UsersIcon />}
          aria-label={`Applicants for ${job.title}`}
        >
          Applicants
        </ButtonLink>
        <ButtonLink
          to={`${jobPath}/edit`}
          variant="secondary"
          icon={<PencilIcon />}
          aria-label={`Edit ${job.title}`}
        >
          Edit
        </ButtonLink>
        <Button
          variant="secondary"
          aria-disabled={isUpdating || undefined}
          icon={isUpdating ? <Spinner /> : undefined}
          aria-label={`${toggleLabel} ${job.title}`}
          onClick={() => {
            onToggleStatus(job);
          }}
        >
          {toggleLabel}
        </Button>
      </div>
    </ItemCard>
  );
}
