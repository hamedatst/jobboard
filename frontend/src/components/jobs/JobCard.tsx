import { Link } from "react-router-dom";

import type { Job } from "../../types/jobs";
import { Card } from "../ui/Card";
import styles from "./JobCard.module.css";

interface JobCardProps {
  job: Job;
  fromSearch?: string;
}

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function summarizeDescription(description: string, maxChars = 190): string {
  const normalized = description.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) {
    return normalized;
  }
  return `${normalized.slice(0, maxChars).trimEnd()}...`;
}

export function JobCard({ job, fromSearch }: JobCardProps) {
  const linkState = fromSearch ? { fromSearch } : undefined;

  return (
    <Card as="article" className={styles.card}>
      <div className={styles.topRow}>
        <div className={styles.titleGroup}>
          <h3 className={styles.title}>
            <Link to={`/jobs/${job.id}`} state={linkState} className={styles.titleLink}>
              {job.title}
            </Link>
          </h3>
          <p className={styles.company}>{job.company_name}</p>
        </div>
      </div>

      <ul className={styles.metaList} aria-label="Job attributes">
        <li className={styles.metaTag}>{job.location}</li>
        <li className={styles.metaTag}>{job.work_mode}</li>
        <li className={styles.metaTag}>{job.employment_type}</li>
      </ul>

      <p className={styles.excerpt}>{summarizeDescription(job.description)}</p>

      <div className={styles.footerRow}>
        <p className={styles.postedDate}>
          Posted <time dateTime={job.created_at}>{formatDate(job.created_at)}</time>
        </p>
        <Link to={`/jobs/${job.id}`} state={linkState} className={styles.detailsLink}>
          View details
        </Link>
      </div>
    </Card>
  );
}
