import { useLocation } from 'react-router';

import { Alert } from '../../components/feedback/Alert';
import { JobFacts } from '../../components/jobs/JobFacts';
import { Container } from '../../components/layout/Container';
import { Panel } from '../../components/layout/Panel';
import { BackLink } from '../../components/navigation/BackLink';
import { jobPageBackLink } from '../../jobs/backLink';
import { CLOSED_JOB_NOTICE } from '../../jobs/messages';
import type { Job } from '../../types/job';
import pageStyles from '../Page.module.css';
import { JobApplicationPanel } from './JobApplicationPanel';
import styles from './JobDetailsView.module.css';
import { JobSummaryPanel } from './JobSummaryPanel';

interface JobDetailsViewProps {
  job: Job;
  /** The signed-in employer owns the job and may manage it. */
  isOwner: boolean;
}

/**
 * A job's page: the full description, with the ways to apply (or to manage
 * the job, for its employer) and its summary in a side column on wide screens.
 */
export function JobDetailsView({ job, isOwner }: JobDetailsViewProps) {
  const back = jobPageBackLink(useLocation().state);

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
          <Panel title="Job description">
            <p className={styles.description}>{job.description}</p>
          </Panel>
        </div>

        <div className={styles.side}>
          {!isOwner && job.status === 'Published' && <JobApplicationPanel job={job} />}
          <JobSummaryPanel job={job} isOwner={isOwner} />
        </div>
      </div>
    </Container>
  );
}
