import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Job } from '../../types/jobs';
import { formatShortDate, truncateText } from '../../utils/format';
import { jobStatusBadge } from '../../utils/status';
import { Badge } from '../ui/Badge';

interface JobCardProps {
  job: Job;
  showStatus?: boolean;
  returnTo?: string;
  actions?: ReactNode;
}

export function JobCard({ job, showStatus = false, returnTo, actions }: JobCardProps) {
  const linkState = returnTo ? { returnTo } : undefined;
  const statusBadge = jobStatusBadge(job.status);
  const cardClass = job.status === 'Closed' ? 'card job-card job-card--closed' : 'card job-card';

  return (
    <article className={cardClass}>
      <div className="job-card__header">
        <div className="job-card__heading">
          <h2 className="job-card__title">
            <Link to={`/jobs/${job.id}`} state={linkState} className="job-card__title-link">
              {job.title}
            </Link>
          </h2>
          <p className="job-card__company">
            {job.company_name} · {job.location}
          </p>
        </div>

        <div className="job-card__badges">
          {showStatus ? (
            <Badge variant={statusBadge.variant} label={statusBadge.label} />
          ) : null}
          <Badge variant="neutral" label={job.work_mode} />
          <Badge variant="neutral" label={job.employment_type} />
        </div>
      </div>

      <p className="job-card__excerpt">{truncateText(job.description)}</p>

      <div className="job-card__footer">
        <span className="job-card__date">
          Posted <time dateTime={job.created_at}>{formatShortDate(job.created_at)}</time>
        </span>
        <div className="job-card__actions">
          {actions ?? (
            <Link to={`/jobs/${job.id}`} state={linkState} className="btn btn--secondary">
              View details
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
