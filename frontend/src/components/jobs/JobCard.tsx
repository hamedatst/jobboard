import { Link } from "react-router-dom";
import type { Job } from "../../types/job";
import { formatShortDate } from "../../utils/date";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";
import styles from "./JobCard.module.css";

export interface JobCardProps {
  job: Job;
  backTo?: string;
}

export function JobCard({ job, backTo }: JobCardProps) {
  const linkState = backTo ? { backTo } : undefined;
  return (
    <Card as="article" className={styles.card}>
      <div className={styles.topRow}>
        <div className={styles.titleGroup}>
          <h2 className={styles.title}>
            <Link to={`/jobs/${job.id}`} state={linkState} className={styles.titleLink}>
              {job.title}
            </Link>
          </h2>
          <p className={styles.company}>{job.company_name}</p>
        </div>
        <StatusBadge tone="neutral" label={job.work_mode} />
      </div>

      <div className={styles.metaRow} aria-label="Job attributes">
        <span className={styles.metaTag}>Location: {job.location}</span>
        <span className={styles.metaTag}>{job.employment_type}</span>
      </div>

      <p className={styles.excerpt}>{job.description}</p>

      <div className={styles.footer}>
        <span className={styles.date}>
          Posted <time dateTime={job.created_at}>{formatShortDate(job.created_at)}</time>
        </span>
        <Link to={`/jobs/${job.id}`} state={linkState} className={styles.detailsLink}>
          View details
        </Link>
      </div>
    </Card>
  );
}
