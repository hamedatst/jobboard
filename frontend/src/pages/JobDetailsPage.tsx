import { useId } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { fetchJob } from '../api/jobs';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ArrowLeftIcon, BuildingIcon, PencilIcon } from '../components/ui/icons';
import { LoadingState } from '../components/ui/LoadingState';
import { StatusBadge } from '../components/ui/StatusBadge';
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
          <p>It no longer appears in search results and does not accept new applications.</p>
        </Alert>
      ) : null}

      <Card aria-labelledby={descriptionHeadingId} className={styles.descriptionCard}>
        <h2 id={descriptionHeadingId} className={styles.sectionTitle}>
          About the role
        </h2>
        <p className={styles.description}>{job.description}</p>
      </Card>
    </article>
  );
}

/** The complete description of one job, published or closed. Public. */
export function JobDetailsPage() {
  const { jobId } = useParams();
  const location = useLocation();
  const id = parseJobId(jobId);
  const { state, retry } = useRemoteData(`job:${String(id)}`, (signal) =>
    id === null ? Promise.reject(new Error('Invalid job id.')) : fetchJob(id, signal),
  );

  if (id === null || (state.status === 'error' && isNotFound(state.error))) {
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
