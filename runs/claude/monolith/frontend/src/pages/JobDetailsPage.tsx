import { useId } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { fetchJob } from '../api/jobs';
import { PageLoadFailure } from '../components/feedback/LoadFailure';
import { PageLoading } from '../components/feedback/PageLoading';
import { Alert } from '../components/ui/Alert';
import { BackLink } from '../components/ui/BackLink';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PencilIcon, UsersIcon } from '../components/ui/icons';
import { ApplySection } from '../features/applications/ApplySection';
import { useAuth } from '../features/auth/useAuth';
import { useSession } from '../features/auth/useSession';
import { CompanyAvatar } from '../features/jobs/CompanyAvatar';
import { JobFacts } from '../features/jobs/JobFacts';
import { readReturnSearch } from '../features/jobs/jobNavigationState';
import { JobNotFound } from '../features/jobs/JobNotFound';
import { parseJobId } from '../features/jobs/jobSearchParams';
import { JobStatusBadge } from '../features/jobs/JobStatusBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import { formatDate } from '../lib/format';
import { isNotFound } from '../lib/requestErrors';
import type { Job } from '../types/jobs';
import styles from './JobDetailsPage.module.css';

/** Actions for the employer who posted the job, shown instead of the application form. */
function OwnerActions({ job }: { job: Job }) {
  const headingId = useId();
  const jobPath = `/employer/jobs/${String(job.id)}`;

  return (
    <Card aria-labelledby={headingId} className={styles.ownerCard}>
      <h2 id={headingId} className={styles.sectionTitle}>
        Manage this job
      </h2>
      <p className={styles.ownerNote}>You posted this job. Only you see these actions.</p>
      <div className={styles.ownerActions}>
        <ButtonLink to={`${jobPath}/edit`} variant="secondary" icon={<PencilIcon />}>
          Edit job
        </ButtonLink>
        <ButtonLink to={`${jobPath}/applications`} variant="secondary" icon={<UsersIcon />}>
          View applicants
        </ButtonLink>
      </div>
    </Card>
  );
}

function JobDetails({ job, returnSearch }: { job: Job; returnSearch: string }) {
  useDocumentTitle(job.title);
  const session = useSession();
  const descriptionHeadingId = useId();
  const isOwner = session?.user.id === job.employerId;
  const isClosed = job.status === 'Closed';
  const wasUpdated = job.updatedAt.slice(0, 10) !== job.createdAt.slice(0, 10);

  return (
    <article className={styles.page}>
      <BackLink to={{ pathname: '/jobs', search: returnSearch }}>Back to jobs</BackLink>

      <header className={styles.header}>
        <CompanyAvatar name={job.companyName} size="lg" />
        <div className={styles.headerText}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{job.title}</h1>
            {isClosed ? <JobStatusBadge status={job.status} /> : null}
          </div>
          <p className={styles.company}>
            <span className="visually-hidden">Company: </span>
            {job.companyName}
          </p>
          <JobFacts job={job} />
          <p className={styles.dates}>
            Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
            {wasUpdated ? (
              <>
                {' · '}Updated <time dateTime={job.updatedAt}>{formatDate(job.updatedAt)}</time>
              </>
            ) : null}
          </p>
        </div>
      </header>

      {isClosed ? (
        <Alert tone="info" title="This job is closed">
          <p>
            It is hidden from job search and its page is visible only to you. Reopen it from{' '}
            <Link to="/employer/jobs">My jobs</Link> to publish it again.
          </p>
        </Alert>
      ) : null}

      <div className={styles.body}>
        <Card aria-labelledby={descriptionHeadingId} className={styles.descriptionCard}>
          <h2 id={descriptionHeadingId} className={styles.sectionTitle}>
            About the role
          </h2>
          <p className={styles.description}>{job.description}</p>
        </Card>
        <div className={styles.aside}>
          {isOwner ? <OwnerActions job={job} /> : null}
          {isClosed ? null : <ApplySection jobId={job.id} />}
        </div>
      </div>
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
      return <PageLoading title="Job details" label="Loading job…" />;
    case 'error':
      return (
        <PageLoadFailure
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
    return <PageLoading title="Job details" label="Loading job…" />;
  }
  return session === null ? (
    <JobDetailsLoader key={id} jobId={id} />
  ) : (
    <JobDetailsLoader key={id} jobId={id} accessToken={session.accessToken} />
  );
}
