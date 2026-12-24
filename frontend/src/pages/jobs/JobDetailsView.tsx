import { useId } from 'react';
import { useLocation } from 'react-router';

import { Alert } from '../../components/feedback/Alert';
import { JobFacts } from '../../components/jobs/JobFacts';
import { JobStatusBadge } from '../../components/jobs/JobStatusBadge';
import { Container } from '../../components/layout/Container';
import { BackLink } from '../../components/navigation/BackLink';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { CLOSED_JOB_NOTICE } from '../../jobs/messages';
import { EMPLOYER_JOBS_PATH, editJobPath } from '../../jobs/paths';
import { JOB_SEARCH_PATH } from '../../jobs/searchParams';
import { redirectTarget } from '../../navigation/locationState';
import type { Job } from '../../types/job';
import { formatDate } from '../../utils/format';
import pageStyles from '../Page.module.css';
import styles from './JobDetailsView.module.css';

/** Where the back link leads: the list the job was opened from, if known. */
function backLinkOf(locationState: unknown): { to: string; label: string } {
  const from = redirectTarget(locationState, '');
  if (from === EMPLOYER_JOBS_PATH || from.startsWith(`${EMPLOYER_JOBS_PATH}?`)) {
    return { to: from, label: 'Back to my jobs' };
  }
  if (from === JOB_SEARCH_PATH || from.startsWith(`${JOB_SEARCH_PATH}?`)) {
    return { to: from, label: 'Back to search results' };
  }
  return { to: JOB_SEARCH_PATH, label: 'Browse all jobs' };
}

interface JobDetailsViewProps {
  job: Job;
  /** The signed-in employer owns the job and may manage it. */
  isOwner: boolean;
}

export function JobDetailsView({ job, isOwner }: JobDetailsViewProps) {
  const location = useLocation();
  const descriptionId = useId();
  const summaryId = useId();
  const back = backLinkOf(location.state);
  const wasUpdated = formatDate(job.updatedAt) !== formatDate(job.createdAt);

  return (
    <Container className={pageStyles.page}>
      <BackLink to={back.to}>{back.label}</BackLink>
      <div className={styles.layout}>
        <div className={styles.main}>
          <header className={styles.header}>
            <p className={styles.company}>{job.companyName}</p>
            <h1 className={styles.title}>{job.title}</h1>
            <JobFacts
              location={job.location}
              workMode={job.workMode}
              employmentType={job.employmentType}
            />
          </header>
          {job.status === 'Closed' && (
            <Alert variant="info" announce={false}>
              {CLOSED_JOB_NOTICE}
            </Alert>
          )}
          <section className={styles.card} aria-labelledby={descriptionId}>
            <h2 id={descriptionId} className={styles.cardTitle}>
              Job description
            </h2>
            <p className={styles.description}>{job.description}</p>
          </section>
        </div>

        <section className={styles.card} aria-labelledby={summaryId}>
          <h2 id={summaryId} className={styles.cardTitle}>
            Job summary
          </h2>
          <dl className={styles.summary}>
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
                <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
              </dd>
            </div>
            {wasUpdated && (
              <div>
                <dt>Last updated</dt>
                <dd>
                  <time dateTime={job.updatedAt}>{formatDate(job.updatedAt)}</time>
                </dd>
              </div>
            )}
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
            <div className={styles.actions}>
              <ButtonLink to={editJobPath(job.id)} fullWidth>
                Edit job
              </ButtonLink>
              <ButtonLink to={EMPLOYER_JOBS_PATH} variant="secondary" fullWidth>
                Manage my jobs
              </ButtonLink>
            </div>
          )}
        </section>
      </div>
    </Container>
  );
}
