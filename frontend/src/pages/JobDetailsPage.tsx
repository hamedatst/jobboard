import { useLocation } from 'react-router';

import { editJobPath, jobApplicantsPath } from '../app/paths';
import { Alert } from '../components/ui/Alert';
import { BackLink } from '../components/ui/BackLink';
import { ButtonLink } from '../components/ui/ButtonLink';
import { FormattedDate } from '../components/ui/FormattedDate';
import { Panel } from '../components/ui/Panel';
import { BuildingIcon, PencilIcon, UsersIcon } from '../components/ui/icons';
import { ApplyPanel } from '../features/applications/ApplyPanel';
import { useAuth } from '../features/auth/useAuth';
import { JobFacts } from '../features/jobs/JobFacts';
import { JobLoader } from '../features/jobs/JobLoader';
import { JobStatusBadge } from '../features/jobs/JobStatusBadge';
import {
  type JobNavigationState,
  readBackLink,
  readDashboardLink,
} from '../features/jobs/jobNavigation';
import { isJobOwner } from '../features/jobs/jobOwnership';
import type { Job } from '../types/jobs';
import { pageTitle } from '../utils/pageTitle';
import styles from './JobDetailsPage.module.css';

/** The complete description of a job. Closed jobs are only shown to their employer. */
export function JobDetailsPage() {
  const { user } = useAuth();
  const location = useLocation();
  return (
    <JobLoader>
      {(job) => (
        <JobDetails
          job={job}
          isOwner={isJobOwner(user, job)}
          backLink={readBackLink(location.state)}
          dashboardLink={readDashboardLink(location.state)}
        />
      )}
    </JobLoader>
  );
}

interface JobDetailsProps {
  job: Job;
  /** The signed-in employer posted this job and may manage it. */
  isOwner: boolean;
  backLink: { to: string; label: string };
  /** The page of the employer's dashboard to return to from the management pages. */
  dashboardLink: string;
}

function JobDetails({ job, isOwner, backLink, dashboardLink }: JobDetailsProps) {
  const managementState: JobNavigationState = { from: dashboardLink };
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
                <ButtonLink to={editJobPath(job.id)} state={managementState}>
                  <PencilIcon />
                  Edit job
                </ButtonLink>
                <ButtonLink
                  to={jobApplicantsPath(job.id)}
                  state={managementState}
                  variant="secondary"
                >
                  <UsersIcon />
                  View applicants
                </ButtonLink>
                <ButtonLink to={dashboardLink} variant="secondary">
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
