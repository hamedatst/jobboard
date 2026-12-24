import { useId } from 'react';

import {
  ApplicationDates,
  ApplicationDetails,
} from '../../components/applications/ApplicationDetails';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { ApplicationStatusForm } from '../../components/applications/ApplicationStatusForm';
import { Alert } from '../../components/feedback/Alert';
import type { Applicant, ApplicationStatus } from '../../types/application';
import styles from './ApplicantItem.module.css';

interface ApplicantItemProps {
  applicant: Applicant;
  /** The status of this application is being saved. */
  isUpdating: boolean;
  /** Why the last status change of this application failed, if it did. */
  statusError?: string;
  onUpdateStatus: (applicant: Applicant, status: ApplicationStatus) => void;
}

/**
 * An application as the job's employer reviews it: the applicant's email,
 * cover letter and résumé link, the current status and a way to change it.
 */
export function ApplicantItem({
  applicant,
  isUpdating,
  statusError,
  onUpdateStatus,
}: ApplicantItemProps) {
  const titleId = useId();

  return (
    <article className={styles.item} aria-labelledby={titleId}>
      <div className={styles.header}>
        <h3 id={titleId} className={styles.email}>
          {applicant.candidateEmail}
        </h3>
        <ApplicationStatusBadge status={applicant.status} />
      </div>
      <ApplicationDates application={applicant} />
      <ApplicationDetails application={applicant} />
      <div className={styles.review}>
        <ApplicationStatusForm
          status={applicant.status}
          applicantName={applicant.candidateEmail}
          isUpdating={isUpdating}
          onUpdate={(status) => {
            onUpdateStatus(applicant, status);
          }}
        />
        {statusError && <Alert variant="error">{statusError}</Alert>}
      </div>
    </article>
  );
}
