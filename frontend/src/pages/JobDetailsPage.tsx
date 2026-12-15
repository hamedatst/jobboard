import { useId } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { fetchJob } from '../api/jobs';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ArrowLeftIcon, BuildingIcon, PencilIcon } from '../components/ui/icons';
import { LoadingState } from '../components/ui/LoadingState';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../features/auth/useAuth';
import { ApplySection } from '../features/applications/ApplySection';
import { useSession } from '../features/auth/useSession';
import { isNotFound } from '../features/jobs/jobErrors';
import { JobFacts } from '../features/jobs/JobFacts';
import { readReturnSearch } from '../features/jobs/jobNavigationState';
import { formatDate } from '../features/jobs/jobOptions';
import { parseJobId } from '../features/jobs/jobSearchParams';
import { JobNotFound, LoadFailure } from '../features/jobs/LoadFailure';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import type { Job } from '../types/jobs';
import styles from './JobDetailsPage.module.css';

function JobDetails({ job, returnSearch }: { job: Job; returnSearch: string }) {
  useDocumentTitle(job.title);
  const session = useSession();
  const descriptionHeadingId = useId();
  const isOwner = session?.user.id === job.employerId;
  const isClosed = job.status === 'Closed';

  return (
    <article className={styles.page}>
      <Link to={{ pathname: '/jobs', search: returnSearch }} className={styles.backLink}>
        <ArrowLeftIcon />
        Back to jobs
      </Link>

      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{job.title}</h1>
          {isClosed ? <StatusBadge tone="neutral" label="Closed" /> : null}
        </div>
        <p className={styles.company}>
          <BuildingIcon />
          <span className="visually-hidden">Company: </span>
          {job.companyName}
        </p>
        <JobFacts job={job} />
        <p className={styles.dates}>
          Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
          {job.updatedAt.slice(0, 10) !== job.createdAt.slice(0, 10) ? (
            <>
              {' · '}Updated <time dateTime={job.updatedAt}>{formatDate(job.updatedAt)}</time>
            </>
          ) : null}
        </p>
        {isOwner ? (
          <div className={styles.ownerActions}>
            <ButtonLink
              to={`/employer/jobs/${String(job.id)}/edit`}
              variant="secondary"
              icon={<PencilIcon />}
            >
              Edit job
            </ButtonLink>
          </div>
        ) : null}
      </header>

      {isClosed ? (
        <Alert tone="info" title="This job is closed">
          <p>
            It is hidden from job search and its page is visible only to you. Reopen it from{' '}
            <Link to="/employer/jobs">My jobs</Link> to publish it again.
          </p>
        </Alert>
      ) : null}

      <Card aria-labelledby={descriptionHeadingId} className={styles.descriptionCard}>
        <h2 id={descriptionHeadingId} className={styles.sectionTitle}>
          About the role
        </h2>
        <p className={styles.description}>{job.description}</p>
      </Card>

      {isClosed ? null : <ApplySection jobId={job.id} />}
    </article>
  );
}

function JobDetailsLoader({ jobId, accessToken }: { jobId: number; accessToken?: string }) {
  const location = useLocation();
  const { state, retry } = useRemoteData(`job:${String(jobId)}:${accessToken ?? ''}`, (signal) =>
    fetchJob(jobId, { accessToken, signal }),
  );

  if (state.status === 'error' && isNotFound(state.error)) {
    return <JobNotFound />;
  }
  switch (state.status) {
    case 'loading':
      return <LoadingState label="Loading job…" />;
    case 'error':
      return (
        <LoadFailure
          error={state.error}
          onRetry={retry}
          actions={
            <ButtonLink to="/jobs" variant="secondary">
              Browse jobs
            </ButtonLink>
          }
        />
      );
    case 'success':
      return <JobDetails job={state.data} returnSearch={readReturnSearch(location.state)} />;
  }
}

/**
 * The complete description of one job. Published jobs are public; a closed job is shown only
 * to the employer who owns it (the API answers 404 to everyone else).
 */
export function JobDetailsPage() {
  const { jobId } = useParams();
  const { state } = useAuth();
  const session = useSession();
  const id = parseJobId(jobId);

  if (id === null) {
    return <JobNotFound />;
  }
  // Wait for a stored login, so that owners of closed jobs are recognised on the first request.
  if (state.status === 'restoring') {
    return <LoadingState label="Loading job…" />;
  }
  return session === null ? (
    <JobDetailsLoader key={id} jobId={id} />
  ) : (
    <JobDetailsLoader key={id} jobId={id} accessToken={session.accessToken} />
  );
}
