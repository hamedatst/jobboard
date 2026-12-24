import { useId } from 'react';
import { Link } from 'react-router';

import { jobPath } from '../../app/paths';
import { FormattedDate } from '../../components/ui/FormattedDate';
import { BuildingIcon } from '../../components/ui/icons';
import type { Job } from '../../types/jobs';
import { excerpt } from '../../utils/text';
import styles from './JobCard.module.css';
import { JobFacts } from './JobFacts';
import type { JobNavigationState } from './jobNavigation';

const EXCERPT_LENGTH = 180;

interface JobCardProps {
  job: Job;
  /** The list URL, so the details page can link back to it. */
  from: string;
}

/** Summary of a published job in the search results; the whole card opens the job. */
export function JobCard({ job, from }: JobCardProps) {
  const titleId = useId();
  const state: JobNavigationState = { from };
  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <div className={styles.heading}>
        <h3 id={titleId} className={styles.title}>
          <Link to={jobPath(job.id)} state={state} className={styles.link}>
            {job.title}
          </Link>
        </h3>
        <p className={styles.company}>
          <BuildingIcon className={styles.companyIcon} />
          {job.companyName}
        </p>
      </div>
      <JobFacts job={job} />
      <p className={styles.excerpt}>{excerpt(job.description, EXCERPT_LENGTH)}</p>
      <p className={styles.posted}>
        Posted <FormattedDate value={job.createdAt} />
      </p>
    </article>
  );
}
