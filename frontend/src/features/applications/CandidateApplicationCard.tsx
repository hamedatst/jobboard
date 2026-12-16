import { Link } from 'react-router';
import { ItemCard } from '../../components/ui/ListSection';
import { formatDate } from '../../lib/format';
import type { CandidateApplication } from '../../types/applications';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import { ResumeLink } from './ResumeLink';
import styles from './ApplicationCard.module.css';

/**
 * One of the candidate's applications: the job, the submission date, and the current status,
 * with the submitted cover letter and résumé link behind a disclosure.
 */
export function CandidateApplicationCard({ application }: { application: CandidateApplication }) {
  const jobIsOpen = application.jobStatus === 'Published';

  return (
    <ItemCard>
      <div className={styles.heading}>
        <h3 className={styles.title}>
          {jobIsOpen ? (
            <Link to={`/jobs/${String(application.jobId)}`}>{application.jobTitle}</Link>
          ) : (
            application.jobTitle
          )}
        </h3>
        <ApplicationStatusBadge status={application.status} />
      </div>
      <p className={styles.company}>{application.jobCompanyName}</p>
      <p className={styles.meta}>
        Applied on <time dateTime={application.createdAt}>{formatDate(application.createdAt)}</time>
        {jobIsOpen ? null : ' · This job is now closed'}
      </p>
      <details className={styles.details}>
        <summary className={styles.summary}>Your application</summary>
        <div className={styles.detailsBody}>
          <p className={styles.coverLetter}>{application.coverLetter}</p>
          <ResumeLink url={application.resumeUrl} label="Your résumé" />
        </div>
      </details>
    </ItemCard>
  );
}
