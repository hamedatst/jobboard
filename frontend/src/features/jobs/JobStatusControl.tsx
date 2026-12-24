import { type ReactNode, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { errorMessage } from '../../api/httpClient';
import { Button } from '../../components/ui/Button';
import { SaveFeedback } from '../../components/ui/SaveFeedback';
import type { Job, JobStatus } from '../../types/jobs';
import styles from './JobStatusControl.module.css';

interface JobStatusControlProps {
  job: Job;
  /** Saves a new status; rejects with an `ApiError` when the change fails. */
  onStatusChange: (job: Job, status: JobStatus) => Promise<void>;
  /** Other actions for the job, shown in the same row before the status button. */
  children?: ReactNode;
}

const STATUS_MESSAGES: Record<JobStatus, string> = {
  Closed: 'Job closed. It no longer appears in job search.',
  Published: 'Job published again. It appears in job search.',
};

/**
 * Closes or republishes a job. Closing asks for confirmation inline, since it hides the job
 * from candidates; publishing again does not. Focus returns to the status button afterwards.
 */
export function JobStatusControl({ job, onStatusChange, children }: JobStatusControlProps) {
  const confirmTextId = useId();
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const statusButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);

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
    <>
      <div className={styles.actions}>
        {children}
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
          <div className={styles.actions}>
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

      <SaveFeedback error={error} message={message} />
    </>
  );
}
