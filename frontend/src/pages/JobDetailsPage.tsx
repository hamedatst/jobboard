import { useLocation, useParams } from 'react-router';

import { ApiError, errorMessage } from '../api/httpClient';
import { fetchJob } from '../api/jobsApi';
import { Alert } from '../components/ui/Alert';
import { BackLink } from '../components/ui/BackLink';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { FormattedDate } from '../components/ui/FormattedDate';
import { LoadingIndicator } from '../components/ui/LoadingIndicator';
import { Panel } from '../components/ui/Panel';
import { AlertTriangleIcon, BuildingIcon, PencilIcon, UsersIcon } from '../components/ui/icons';
import { ApplyPanel } from '../features/applications/ApplyPanel';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useAuth } from '../features/auth/useAuth';
import { JobFacts } from '../features/jobs/JobFacts';
import { JobStatusBadge } from '../features/jobs/JobStatusBadge';
import { JobUnavailable } from '../features/jobs/JobUnavailable';
import {
  EMPLOYER_JOBS_PATH,
  editJobPath,
  jobApplicantsPath,
  parseJobId,
  readBackLink,
} from '../features/jobs/jobNavigation';
import { useResource } from '../hooks/useResource';
import type { Job } from '../types/jobs';
import { focusMainContent } from '../utils/focus';
import { pageTitle } from '../utils/pageTitle';
import styles from './JobDetailsPage.module.css';

/** The complete description of a job. Closed jobs are only shown to their employer. */
export function JobDetailsPage() {
  const id = parseJobId(useParams().jobId);
  return id === null ? <JobUnavailable /> : <JobDetailsLoader key={id} id={id} />;
}

function JobDetailsLoader({ id }: { id: number }) {
  const { user } = useAuth();
  const { accessToken, handleAuthError } = useAccessToken();
  const location = useLocation();
  // Signed-in employers send their token so they can also open their own closed jobs.
  const { state, retry } = useResource(
    `${id}|${accessToken ?? ''}`,
    (signal) => fetchJob(id, { accessToken, signal }),
    { onError: handleAuthError },
  );

  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label="Loading job…" />;
    case 'error':
      if (state.error instanceof ApiError && state.error.status === 404) {
        return <JobUnavailable />;
      }
      return (
        <>
          <title>{pageTitle('Job unavailable')}</title>
          <EmptyState
            headingLevel="h1"
            icon={<AlertTriangleIcon />}
            title="We couldn’t load this job"
            description={errorMessage(state.error)}
            action={
              <Button
                onClick={() => {
                  focusMainContent();
                  retry();
                }}
              >
                Try again
              </Button>
            }
          />
        </>
      );
    case 'success': {
      const job = state.data;
      const isOwner = user?.role === 'Employer' && user.id === job.employerId;
      return <JobDetails job={job} isOwner={isOwner} backLink={readBackLink(location.state)} />;
    }
  }
}

interface JobDetailsProps {
  job: Job;
  /** The signed-in employer posted this job and may manage it. */
  isOwner: boolean;
  backLink: { to: string; label: string };
}

function JobDetails({ job, isOwner, backLink }: JobDetailsProps) {
  return (
    <article className={styles.page} aria-labelledby="job-title">
      <title>{pageTitle(`${job.title} at ${job.companyName}`)}</title>
      <BackLink to={backLink.to}>{backLink.label}</BackLink>

      <header className={styles.header}>
        <p className={styles.company}>
          <BuildingIcon className={styles.companyIcon} />
          {job.companyName}
        </p>
        <h1 id="job-title" className={styles.title}>
          {job.title}
        </h1>
        <JobFacts job={job} />
      </header>

      {isOwner && job.status === 'Closed' && (
        <Alert tone="info" title="This job is closed">
          It’s hidden from job search and only you can see it. Edit the job to publish it again.
        </Alert>
      )}

      <div className={styles.columns}>
        <Panel title="About the role">
          <p className={styles.description}>{job.description}</p>
        </Panel>

        <div className={styles.sidebar}>
          <Panel title="Overview">
            <dl className={styles.overview}>
              <div>
                <dt>Company</dt>
                <dd>{job.companyName}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{job.location}</dd>
              </div>
              <div>
                <dt>Work mode</dt>
                <dd>{job.workMode}</dd>
              </div>
              <div>
                <dt>Employment type</dt>
                <dd>{job.employmentType}</dd>
              </div>
              <div>
                <dt>Posted</dt>
                <dd>
                  <FormattedDate value={job.createdAt} />
                </dd>
              </div>
              {isOwner && (
                <div>
                  <dt>Status</dt>
                  <dd>
                    <JobStatusBadge status={job.status} />
                  </dd>
                </div>
              )}
            </dl>
            {isOwner && (
              <div className={styles.ownerActions}>
                <ButtonLink to={editJobPath(job.id)}>
                  <PencilIcon className={styles.actionIcon} />
                  Edit job
                </ButtonLink>
                <ButtonLink to={jobApplicantsPath(job.id)} variant="secondary">
                  <UsersIcon className={styles.actionIcon} />
                  View applicants
                </ButtonLink>
                <ButtonLink to={EMPLOYER_JOBS_PATH} variant="secondary">
                  Manage your jobs
                </ButtonLink>
              </div>
            )}
          </Panel>
          {!isOwner && <ApplyPanel job={job} />}
        </div>
      </div>
    </article>
  );
}
