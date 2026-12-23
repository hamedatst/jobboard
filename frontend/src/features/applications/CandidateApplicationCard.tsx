import { useId } from 'react';
import { Link } from 'react-router';

import { FormattedDate } from '../../components/ui/FormattedDate';
import { LockIcon } from '../../components/ui/icons';
import type { CandidateApplication } from '../../types/applications';
import { type JobNavigationState, jobPath } from '../jobs/jobNavigation';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import styles from './ApplicationCard.module.css';
import { ResumeLink } from './ResumeLink';

interface CandidateApplicationCardProps {
  application: CandidateApplication;
  /** The dashboard URL, so the job page can link back to it. */
  from: string;
}

/** One of the candidate's applications: the job, when it was sent and its current status. */
export function CandidateApplicationCard({ application, from }: CandidateApplicationCardProps) {
  const titleId = useId();
  const navigationState: JobNavigationState = { from };
  const isJobOpen = application.jobStatus === 'Published';

  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <h3 id={titleId} className={styles.title}>
            {/* Closed jobs are no longer public, so there is no page to link to. */}
            {isJobOpen ? (
              <Link to={jobPath(application.jobId)} state={navigationState}>
                {application.jobTitle}
              </Link>
            ) : (
              application.jobTitle
            )}
          </h3>
          <p className={styles.subtitle}>{application.companyName}</p>
        </div>
        <ApplicationStatusBadge status={application.status} />
      </div>

      <p className={styles.dates}>
        <span>
          Applied <FormattedDate value={application.createdAt} />
        </span>
        {application.updatedAt !== application.createdAt && (
          <span>
            Updated <FormattedDate value={application.updatedAt} />
          </span>
        )}
      </p>

      {!isJobOpen && (
        <p className={styles.note}>
          <LockIcon className={styles.noteIcon} />
          This job has been closed. Your application is kept and can still be reviewed.
        </p>
      )}

      <details className={styles.details}>
        <summary>Your cover letter{application.resumeUrl ? ' and résumé link' : ''}</summary>
        <div className={styles.detailsBody}>
          <p className={styles.letter}>{application.coverLetter}</p>
          {application.resumeUrl && <ResumeLink url={application.resumeUrl} />}
        </div>
      </details>
    </article>
  );
}
