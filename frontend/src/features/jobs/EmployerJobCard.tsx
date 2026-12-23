import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';

import { errorMessage } from '../../api/httpClient';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { FormattedDate } from '../../components/ui/FormattedDate';
import { PencilIcon, UsersIcon } from '../../components/ui/icons';
import type { Job, JobStatus } from '../../types/jobs';
import styles from './EmployerJobCard.module.css';
import { JobFacts } from './JobFacts';
import { JobStatusBadge } from './JobStatusBadge';
import { type JobNavigationState, editJobPath, jobApplicantsPath, jobPath } from './jobNavigation';

interface EmployerJobCardProps {
  job: Job;
  /** The dashboard URL, so the job pages can link back to it. */
  from: string;
  /** Saves a new status; rejects with an `ApiError` when the change fails. */
  onStatusChange: (job: Job, status: JobStatus) => Promise<void>;
}

const STATUS_MESSAGES: Record<JobStatus, string> = {
  Closed: 'Job closed. It no longer appears in job search.',
  Published: 'Job published again. It appears in job search.',
};

/**
 * One of the employer's jobs with its status and management actions. Closing asks for
 * confirmation inline; publishing a closed job again does not.
 */
export function EmployerJobCard({ job, from, onStatusChange }: EmployerJobCardProps) {
  const titleId = useId();
  const confirmTextId = useId();
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const statusButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const navigationState: JobNavigationState = { from };

  function askToClose() {
    flushSync(() => {
      setIsConfirmingClose(true);
      setError(null);
      setMessage('');
    });
    confirmButton.current?.focus();
  }

  function cancelClose() {
    flushSync(() => {
      setIsConfirmingClose(false);
    });
    statusButton.current?.focus();
  }

  async function changeStatus(status: JobStatus) {
    setIsSaving(true);
    setError(null);
    setMessage('');
    try {
      await onStatusChange(job, status);
      flushSync(() => {
        setIsConfirmingClose(false);
        setMessage(STATUS_MESSAGES[status]);
      });
      statusButton.current?.focus();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <h3 id={titleId} className={styles.title}>
            <Link to={jobPath(job.id)} state={navigationState}>
              {job.title}
            </Link>
          </h3>
          <p className={styles.company}>{job.companyName}</p>
        </div>
        <JobStatusBadge status={job.status} />
      </div>
      <JobFacts job={job} />
      <p className={styles.dates}>
        <span>
          Posted <FormattedDate value={job.createdAt} />
        </span>
        {job.updatedAt !== job.createdAt && (
          <span>
            Updated <FormattedDate value={job.updatedAt} />
          </span>
        )}
      </p>

      <div className={styles.actions}>
        <ButtonLink
          to={jobApplicantsPath(job.id)}
          variant="secondary"
          size="small"
          aria-label={`Applicants for ${job.title}`}
        >
          <UsersIcon className={styles.icon} />
          Applicants
        </ButtonLink>
        <ButtonLink
          to={editJobPath(job.id)}
          variant="secondary"
          size="small"
          aria-label={`Edit ${job.title}`}
        >
          <PencilIcon className={styles.icon} />
          Edit
        </ButtonLink>
        {job.status === 'Published' ? (
          <Button
            ref={statusButton}
            variant="secondary"
            size="small"
            aria-label={`Close job: ${job.title}`}
            aria-expanded={isConfirmingClose}
            onClick={isConfirmingClose ? cancelClose : askToClose}
          >
            Close job
          </Button>
        ) : (
          <Button
            ref={statusButton}
            variant="secondary"
            size="small"
            isLoading={isSaving}
            loadingText="Publishing…"
            aria-label={isSaving ? undefined : `Publish again: ${job.title}`}
            onClick={() => void changeStatus('Published')}
          >
            Publish again
          </Button>
        )}
      </div>

      {isConfirmingClose && (
        <div role="group" aria-labelledby={confirmTextId} className={styles.confirm}>
          <p id={confirmTextId}>
            <strong>Close this job?</strong> It will no longer appear in job search. Existing
            applications are kept, and you can publish the job again later.
          </p>
          <div className={styles.confirmActions}>
            <Button
              ref={confirmButton}
              size="small"
              isLoading={isSaving}
              loadingText="Closing…"
              onClick={() => void changeStatus('Closed')}
            >
              Yes, close job
            </Button>
            <Button variant="secondary" size="small" onClick={cancelClose}>
              Keep it open
            </Button>
          </div>
        </div>
      )}

      {error && <Alert tone="error" title={error} />}
      <p role="status" className={styles.message}>
        {message}
      </p>
    </article>
  );
}
