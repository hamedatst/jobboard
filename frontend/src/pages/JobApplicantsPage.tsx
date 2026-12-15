import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  APPLICATIONS_PAGE_SIZE,
  fetchJobApplicants,
  updateApplicationStatus,
} from '../api/applications';
import { fetchJob } from '../api/jobs';
import { Alert } from '../components/ui/Alert';
import { Button, ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ArrowLeftIcon } from '../components/ui/icons';
import { LoadingState } from '../components/ui/LoadingState';
import { PageMessage } from '../components/ui/PageMessage';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { StatusBadge } from '../components/ui/StatusBadge';
import { describeStatusChangeFailure } from '../features/applications/applicationErrors';
import {
  APPLICATION_STATUS_TONES,
  STATUS_ACTION_LABELS,
  STATUS_PENDING_LABELS,
  statusConfirmation,
} from '../features/applications/applicationStatus';
import { ResumeLink } from '../features/applications/ResumeLink';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { isNotFound, isUnauthenticated } from '../features/jobs/jobErrors';
import { formatDate } from '../features/jobs/jobOptions';
import { parseJobId, readPageNumber } from '../features/jobs/jobSearchParams';
import { JobNotFound, LoadFailure } from '../features/jobs/LoadFailure';
import type { FormMessage } from '../hooks/useForm';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type JobApplicant,
} from '../types/applications';
import type { Job } from '../types/jobs';
import styles from './JobApplicantsPage.module.css';

interface PendingChange {
  applicationId: number;
  status: ApplicationStatus;
}

interface ApplicantItemProps {
  applicant: JobApplicant;
  pending: PendingChange | null;
  onChangeStatus: (applicant: JobApplicant, status: ApplicationStatus) => void;
}

function ApplicantItem({ applicant, pending, onChangeStatus }: ApplicantItemProps) {
  const isBusy = pending?.applicationId === applicant.id;
  const targets = APPLICATION_STATUSES.filter((status) => status !== applicant.status);

  return (
    <li className={styles.item}>
      <div className={styles.itemHeading}>
        <h3 className={styles.email}>
          <a href={`mailto:${applicant.candidateEmail}`}>{applicant.candidateEmail}</a>
        </h3>
        <p className={styles.status}>
          <span className="visually-hidden">Application status: </span>
          <StatusBadge tone={APPLICATION_STATUS_TONES[applicant.status]} label={applicant.status} />
        </p>
      </div>
      <p className={styles.meta}>
        Applied on <time dateTime={applicant.createdAt}>{formatDate(applicant.createdAt)}</time>
      </p>
      <div className={styles.coverLetterBlock}>
        <h4 className={styles.subTitle}>Cover letter</h4>
        <p className={styles.coverLetter}>{applicant.coverLetter}</p>
      </div>
      <ResumeLink url={applicant.resumeUrl} />
      <div className={styles.actions}>
        {targets.map((status) => {
          const label =
            isBusy && pending.status === status
              ? STATUS_PENDING_LABELS[status]
              : STATUS_ACTION_LABELS[status];
          return (
            <Button
              key={status}
              variant={status === 'Reviewed' ? 'primary' : 'secondary'}
              disabled={pending !== null}
              icon={isBusy && pending.status === status ? <Spinner /> : undefined}
              aria-label={`${label}: application from ${applicant.candidateEmail}`}
              onClick={() => {
                onChangeStatus(applicant, status);
              }}
            >
              {label}
            </Button>
          );
        })}
      </div>
    </li>
  );
}

function Applicants({ job, session }: { job: Job; session: ActiveSession }) {
  const [params] = useSearchParams();
  const page = readPageNumber(params.get('page'));
  const { accessToken, expireSession } = session;
  const { state, retry, setData } = useRemoteData(`${String(job.id)}:${String(page)}`, (signal) =>
    fetchJobApplicants(accessToken, job.id, page, signal),
  );
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [failure, setFailure] = useState<FormMessage | null>(null);

  const loadFailedForAuth = state.status === 'error' && isUnauthenticated(state.error);
  useEffect(() => {
    if (loadFailedForAuth) {
      expireSession();
    }
  }, [loadFailedForAuth, expireSession]);

  async function changeStatus(applicant: JobApplicant, status: ApplicationStatus): Promise<void> {
    if (state.status !== 'success') {
      return;
    }
    setPending({ applicationId: applicant.id, status });
    setConfirmation(null);
    setFailure(null);
    try {
      const updated = await updateApplicationStatus(accessToken, applicant.id, status);
      setData({
        ...state.data,
        items: state.data.items.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      });
      setConfirmation(statusConfirmation(applicant.candidateEmail, updated.status));
    } catch (error) {
      if (isUnauthenticated(error)) {
        expireSession();
        return;
      }
      setFailure(describeStatusChangeFailure(error));
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <div role="status" className={styles.messages}>
        {confirmation ? <Alert tone="success" title={confirmation} /> : null}
      </div>
      {failure ? (
        <Alert tone="danger" title={failure.title} role="alert">
          <p>{failure.description}</p>
        </Alert>
      ) : null}
      {state.status === 'loading' || loadFailedForAuth ? (
        <LoadingState label="Loading applicants…" />
      ) : null}
      {state.status === 'error' && !loadFailedForAuth ? (
        <LoadFailure error={state.error} onRetry={retry} />
      ) : null}
      {state.status === 'success' ? (
        state.data.items.length === 0 ? (
          <Card className={styles.empty}>
            <h2 className={styles.emptyTitle}>
              {state.data.total === 0
                ? 'No applications yet'
                : 'There are no applications on this page'}
            </h2>
            <p>
              {state.data.total === 0
                ? 'Candidates who apply for this job will appear here.'
                : 'The list may have changed since the link was created.'}
            </p>
          </Card>
        ) : (
          <section aria-labelledby="applicants-heading" className={styles.listSection}>
            <h2 id="applicants-heading" className={styles.listTitle}>
              Applications <span className={styles.count}>({state.data.total})</span>
            </h2>
            <ul className={styles.list}>
              {state.data.items.map((applicant) => (
                <ApplicantItem
                  key={applicant.id}
                  applicant={applicant}
                  pending={pending}
                  onChangeStatus={(selected, status) => {
                    if (pending === null) {
                      void changeStatus(selected, status);
                    }
                  }}
                />
              ))}
            </ul>
            <Pagination
              label="Applications pages"
              page={page}
              totalPages={Math.ceil(state.data.total / APPLICATIONS_PAGE_SIZE)}
              pageLink={(target) => ({ search: target > 1 ? `?page=${String(target)}` : '' })}
            />
          </section>
        )
      ) : null}
    </>
  );
}

function NotYourJob() {
  useDocumentTitle('Applicants not available');
  return (
    <PageMessage
      eyebrow="Not available"
      title="You can only view applicants for your own jobs"
      description="This job was posted by another employer."
      actions={<ButtonLink to="/employer/jobs">Go to my jobs</ButtonLink>}
    />
  );
}

function JobApplicants({ jobId, session }: { jobId: number; session: ActiveSession }) {
  const { state, retry } = useRemoteData(`job:${String(jobId)}`, (signal) =>
    fetchJob(jobId, { accessToken: session.accessToken, signal }),
  );
  const job = state.status === 'success' ? state.data : null;
  useDocumentTitle(job ? `Applicants for ${job.title}` : 'Applicants');

  if (state.status === 'loading') {
    return <LoadingState label="Loading job…" />;
  }
  if (state.status === 'error') {
    if (isNotFound(state.error)) {
      return <JobNotFound />;
    }
    return <LoadFailure error={state.error} onRetry={retry} />;
  }
  if (state.data.employerId !== session.user.id) {
    return <NotYourJob />;
  }
  const loaded = state.data;

  return (
    <div className={styles.page}>
      <Link to="/employer/jobs" className={styles.backLink}>
        <ArrowLeftIcon />
        Back to my jobs
      </Link>
      <header className={styles.header}>
        <h1 className={styles.title}>Applicants for “{loaded.title}”</h1>
        <p className={styles.jobLine}>
          {loaded.companyName} ·{' '}
          <StatusBadge
            tone={loaded.status === 'Published' ? 'success' : 'neutral'}
            label={loaded.status}
          />
        </p>
      </header>
      {loaded.status === 'Closed' ? (
        <Alert tone="info" title="This job is closed">
          <p>It accepts no new applications. The applications below remain available.</p>
        </Alert>
      ) : null}
      <Applicants job={loaded} session={session} />
    </div>
  );
}

/** Applicants list for an employer-owned job, with status updates. */
export function JobApplicantsPage() {
  const session = useSession();
  const { jobId } = useParams();
  const id = parseJobId(jobId);
  if (session === null) {
    return null;
  }
  return id === null ? <JobNotFound /> : <JobApplicants key={id} jobId={id} session={session} />;
}
