import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { fetchEmployerJobs, JOBS_PAGE_SIZE, setJobStatus } from '../api/jobs';
import { Alert } from '../components/ui/Alert';
import { Button, ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PencilIcon, PlusIcon, UsersIcon } from '../components/ui/icons';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { describeRequestFailure, isUnauthenticated } from '../features/jobs/jobErrors';
import { JobFacts } from '../features/jobs/JobFacts';
import { readEmployerJobsNotice } from '../features/jobs/jobNavigationState';
import { formatDate } from '../features/jobs/jobOptions';
import { readPageNumber } from '../features/jobs/jobSearchParams';
import { LoadFailure } from '../features/jobs/LoadFailure';
import type { FormMessage } from '../hooks/useForm';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import type { Job } from '../types/jobs';
import styles from './EmployerJobsPage.module.css';

const NOTICE_TEXT = {
  created: (title: string) => ({
    title: 'Job published',
    description: `“${title}” is now visible in public job search.`,
  }),
  updated: (title: string) => ({
    title: 'Changes saved',
    description: `Your changes to “${title}” have been saved.`,
  }),
};

interface EmployerJobItemProps {
  job: Job;
  isUpdating: boolean;
  onToggleStatus: (job: Job) => void;
}

function EmployerJobItem({ job, isUpdating, onToggleStatus }: EmployerJobItemProps) {
  const isPublished = job.status === 'Published';
  const busyLabel = isPublished ? 'Closing…' : 'Reopening…';
  const toggleLabel = isUpdating ? busyLabel : isPublished ? 'Close job' : 'Reopen job';

  return (
    <li className={styles.item}>
      <div className={styles.itemMain}>
        <div className={styles.itemHeading}>
          <h3 className={styles.itemTitle}>
            <Link to={`/jobs/${String(job.id)}`}>{job.title}</Link>
          </h3>
          <StatusBadge
            tone={isPublished ? 'success' : 'neutral'}
            label={isPublished ? 'Published' : 'Closed'}
          />
        </div>
        <p className={styles.company}>{job.companyName}</p>
        <JobFacts job={job} />
        <p className={styles.posted}>
          Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
        </p>
      </div>
      <div className={styles.itemActions}>
        <ButtonLink
          to={`/employer/jobs/${String(job.id)}/applications`}
          icon={<UsersIcon />}
          aria-label={`Applicants for ${job.title}`}
        >
          Applicants
        </ButtonLink>
        <ButtonLink
          to={`/employer/jobs/${String(job.id)}/edit`}
          variant="secondary"
          icon={<PencilIcon />}
          aria-label={`Edit ${job.title}`}
        >
          Edit
        </ButtonLink>
        <Button
          variant="secondary"
          disabled={isUpdating}
          icon={isUpdating ? <Spinner /> : undefined}
          aria-label={`${toggleLabel} ${job.title}`}
          onClick={() => {
            onToggleStatus(job);
          }}
        >
          {toggleLabel}
        </Button>
      </div>
    </li>
  );
}

function EmployerJobs({ session }: { session: ActiveSession }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const page = readPageNumber(params.get('page'));
  const { accessToken, expireSession, user } = session;
  const { state, retry, setData } = useRemoteData(`${String(user.id)}:${String(page)}`, (signal) =>
    fetchEmployerJobs(accessToken, page, signal),
  );
  const [updatingJobId, setUpdatingJobId] = useState<number | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [failure, setFailure] = useState<FormMessage | null>(null);
  const notice = readEmployerJobsNotice(location.state);

  const loadFailedForAuth = state.status === 'error' && isUnauthenticated(state.error);
  useEffect(() => {
    if (loadFailedForAuth) {
      expireSession();
    }
  }, [loadFailedForAuth, expireSession]);

  async function toggleStatus(job: Job): Promise<void> {
    if (state.status !== 'success') {
      return;
    }
    const nextStatus = job.status === 'Published' ? 'Closed' : 'Published';
    setUpdatingJobId(job.id);
    setConfirmation(null);
    setFailure(null);
    try {
      const updated = await setJobStatus(accessToken, job.id, nextStatus);
      setData({
        ...state.data,
        items: state.data.items.map((item) => (item.id === updated.id ? updated : item)),
      });
      setConfirmation(
        nextStatus === 'Closed'
          ? `“${updated.title}” is closed. It no longer appears in public search.`
          : `“${updated.title}” is published again and appears in public search.`,
      );
    } catch (error) {
      if (isUnauthenticated(error)) {
        expireSession();
        return;
      }
      setFailure(describeRequestFailure(error));
    } finally {
      setUpdatingJobId(null);
    }
  }

  const noticeText = notice ? NOTICE_TEXT[notice.kind](notice.jobTitle) : null;

  return (
    <>
      <div role="status" className={styles.messages}>
        {noticeText && confirmation === null ? (
          <Alert tone="success" title={noticeText.title}>
            <p>{noticeText.description}</p>
          </Alert>
        ) : null}
        {confirmation ? <Alert tone="success" title={confirmation} /> : null}
      </div>
      {failure ? (
        <Alert tone="danger" title={failure.title} role="alert">
          <p>{failure.description}</p>
        </Alert>
      ) : null}

      {state.status === 'loading' || loadFailedForAuth ? (
        <LoadingState label="Loading your jobs…" />
      ) : null}
      {state.status === 'error' && !loadFailedForAuth ? (
        <LoadFailure error={state.error} onRetry={retry} />
      ) : null}
      {state.status === 'success' ? (
        state.data.items.length === 0 ? (
          <Card className={styles.empty}>
            {state.data.total === 0 ? (
              <>
                <h2 className={styles.emptyTitle}>You have not posted any jobs yet</h2>
                <p>Publish your first job to start receiving applications from candidates.</p>
                <ButtonLink to="/employer/jobs/new" icon={<PlusIcon />}>
                  Post your first job
                </ButtonLink>
              </>
            ) : (
              <>
                <h2 className={styles.emptyTitle}>There are no jobs on this page</h2>
                <ButtonLink to="/employer/jobs">Go to the first page</ButtonLink>
              </>
            )}
          </Card>
        ) : (
          <section aria-labelledby="employer-jobs-heading" className={styles.listSection}>
            <h2 id="employer-jobs-heading" className={styles.listTitle}>
              Your jobs <span className={styles.count}>({state.data.total})</span>
            </h2>
            <ul className={styles.list}>
              {state.data.items.map((job) => (
                <EmployerJobItem
                  key={job.id}
                  job={job}
                  isUpdating={updatingJobId === job.id}
                  onToggleStatus={(selected) => {
                    if (updatingJobId === null) {
                      void toggleStatus(selected);
                    }
                  }}
                />
              ))}
            </ul>
            <Pagination
              label="Your jobs pages"
              page={page}
              totalPages={Math.ceil(state.data.total / JOBS_PAGE_SIZE)}
              pageLink={(target) => ({ search: target > 1 ? `?page=${String(target)}` : '' })}
            />
          </section>
        )
      ) : null}
    </>
  );
}

/** Employer job management dashboard: all own jobs, with editing, closing, and reopening. */
export function EmployerJobsPage() {
  useDocumentTitle('My jobs');
  const session = useSession();
  if (session === null) {
    return null;
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <PageHeader
          title="My jobs"
          description="Publish jobs, keep them up to date, and close them when you stop accepting applications."
        />
        <ButtonLink to="/employer/jobs/new" icon={<PlusIcon />} className={styles.newJob}>
          Post a job
        </ButtonLink>
      </div>
      <EmployerJobs session={session} />
    </div>
  );
}
