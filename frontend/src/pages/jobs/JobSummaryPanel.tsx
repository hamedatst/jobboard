import { jobApplicantsPath } from '../../applications/paths';
import { JobStatusBadge } from '../../components/jobs/JobStatusBadge';
import { Panel } from '../../components/layout/Panel';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { DescriptionItem, DescriptionList } from '../../components/ui/DescriptionList';
import { EMPLOYER_JOBS_PATH, editJobPath } from '../../jobs/paths';
import type { Job } from '../../types/job';
import { formatDate, onDifferentDates } from '../../utils/format';
import styles from './JobSummaryPanel.module.css';

interface JobSummaryPanelProps {
  job: Job;
  /** The signed-in employer owns the job: show its status and management actions. */
  isOwner: boolean;
}

/** The key facts of a job and, for its employer, the ways to manage it. */
export function JobSummaryPanel({ job, isOwner }: JobSummaryPanelProps) {
  const wasUpdated = onDifferentDates(job.createdAt, job.updatedAt);

  return (
    <Panel title="Job summary">
      <DescriptionList>
        <DescriptionItem term="Company">{job.companyName}</DescriptionItem>
        <DescriptionItem term="Location">{job.location}</DescriptionItem>
        <DescriptionItem term="Work mode">{job.workMode}</DescriptionItem>
        <DescriptionItem term="Employment type">{job.employmentType}</DescriptionItem>
        <DescriptionItem term="Posted">
          <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
        </DescriptionItem>
        {wasUpdated && (
          <DescriptionItem term="Last updated">
            <time dateTime={job.updatedAt}>{formatDate(job.updatedAt)}</time>
          </DescriptionItem>
        )}
        {isOwner && (
          <DescriptionItem term="Status">
            <JobStatusBadge status={job.status} />
          </DescriptionItem>
        )}
      </DescriptionList>
      {isOwner && (
        <div className={styles.actions}>
          <ButtonLink to={jobApplicantsPath(job.id)} fullWidth>
            View applicants
          </ButtonLink>
          <ButtonLink to={editJobPath(job.id)} variant="secondary" fullWidth>
            Edit job
          </ButtonLink>
          <ButtonLink to={EMPLOYER_JOBS_PATH} variant="secondary" fullWidth>
            Manage my jobs
          </ButtonLink>
        </div>
      )}
    </Panel>
  );
}
