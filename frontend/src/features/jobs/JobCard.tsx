import { Link } from 'react-router';
import { formatDate } from '../../lib/format';
import type { Job } from '../../types/jobs';
import { CompanyAvatar } from './CompanyAvatar';
import type { JobDetailsState } from './jobNavigationState';
import { JobFacts } from './JobFacts';
import styles from './JobCard.module.css';

const EXCERPT_LENGTH = 220;

function excerpt(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim();
  const characters = Array.from(text);
  return characters.length <= EXCERPT_LENGTH
    ? text
    : `${characters.slice(0, EXCERPT_LENGTH).join('').trimEnd()}…`;
}

interface JobCardProps {
  job: Job;
  /** The search to return to from the details page. */
  returnSearch: string;
}

/** A search result. The title links to the job details; the whole card is clickable. */
export function JobCard({ job, returnSearch }: JobCardProps) {
  const state: JobDetailsState = { returnSearch };

  return (
    <article className={styles.card}>
      <div className={styles.heading}>
        <CompanyAvatar name={job.companyName} />
        <div className={styles.headingText}>
          <h3 className={styles.title}>
            <Link to={`/jobs/${String(job.id)}`} state={state} className={styles.link}>
              {job.title}
            </Link>
          </h3>
          <p className={styles.company}>
            <span className="visually-hidden">Company: </span>
            {job.companyName}
          </p>
        </div>
      </div>
      <JobFacts job={job} />
      <p className={styles.excerpt}>{excerpt(job.description)}</p>
      <p className={styles.posted}>
        Posted <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
      </p>
    </article>
  );
}
