import { useId } from 'react';
import { Link } from 'react-router';

import { jobPath } from '../../jobs/paths';
import type { AppLocationState } from '../../navigation/locationState';
import type { Job } from '../../types/job';
import { formatDate } from '../../utils/format';
import { excerpt } from '../../utils/text';
import styles from './JobCard.module.css';
import { JobFacts } from './JobFacts';

const EXCERPT_LENGTH = 180;

interface JobCardProps {
  job: Job;
  /** The page to return to from the job's details, e.g. the current search. */
  returnTo: string;
}

/** Summary of a published job in the search results, linking to its details. */
export function JobCard({ job, returnTo }: JobCardProps) {
  const titleId = useId();
  const linkState: AppLocationState = { from: returnTo };

  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <div className={styles.header}>
        <h3 id={titleId} className={styles.title}>
          <Link to={jobPath(job.id)} state={linkState} className={styles.link}>
            {job.title}
          </Link>
        </h3>
        <p className={styles.company}>{job.companyName}</p>
      </div>
      <JobFacts
        location={job.location}
        workMode={job.workMode}
        employmentType={job.employmentType}
      />
      <p className={styles.excerpt}>{excerpt(job.description, EXCERPT_LENGTH)}</p>
      <p className={styles.posted}>
        Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
      </p>
    </article>
  );
}
