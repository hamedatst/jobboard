import { useId } from 'react';

import { FormattedDate } from '../../components/ui/FormattedDate';
import cardStyles from '../../styles/card.module.css';
import type { Applicant, ApplicationStatus } from '../../types/applications';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import styles from './ApplicationCard.module.css';
import { ApplicationStatusForm } from './ApplicationStatusForm';
import { ResumeLink } from './ResumeLink';

interface ApplicantCardProps {
  applicant: Applicant;
  /** Saves a new status; rejects with an `ApiError` when the change fails. */
  onStatusChange: (applicant: Applicant, status: ApplicationStatus) => Promise<void>;
}

/** One application to the employer's job: who applied, what they sent, and its status. */
export function ApplicantCard({ applicant, onStatusChange }: ApplicantCardProps) {
  const titleId = useId();
  const { candidateEmail } = applicant;
  const name = candidateEmail ?? `Candidate #${applicant.candidateId}`;

  return (
    <article className={cardStyles.card} aria-labelledby={titleId}>
      <div className={cardStyles.header}>
        <div className={cardStyles.heading}>
          <h3 id={titleId} className={cardStyles.title}>
            {candidateEmail ? <a href={`mailto:${candidateEmail}`}>{candidateEmail}</a> : name}
          </h3>
          {!candidateEmail && (
            <p className={styles.muted}>
              The candidate’s email address isn’t available yet. Reload the page in a moment to see
              it.
            </p>
          )}
        </div>
        <ApplicationStatusBadge status={applicant.status} />
      </div>

      <p className={cardStyles.dates}>
        <span>
          Applied <FormattedDate value={applicant.createdAt} />
        </span>
        {applicant.updatedAt !== applicant.createdAt && (
          <span>
            Updated <FormattedDate value={applicant.updatedAt} />
          </span>
        )}
      </p>

      <div className={styles.content}>
        <h4 className={styles.sectionTitle}>Cover letter</h4>
        <p className={styles.letter}>{applicant.coverLetter}</p>
      </div>
      <div className={styles.content}>
        <h4 className={styles.sectionTitle}>Résumé</h4>
        {applicant.resumeUrl ? (
          <ResumeLink url={applicant.resumeUrl} ownerName={name} />
        ) : (
          <p className={styles.muted}>No résumé link was provided.</p>
        )}
      </div>

      <ApplicationStatusForm
        status={applicant.status}
        applicantName={name}
        onSave={(status) => onStatusChange(applicant, status)}
      />
    </article>
  );
}
