import { useId } from 'react';
import { Link } from 'react-router';

import { CANDIDATE_STATUS_DESCRIPTIONS, CLOSED_JOB_ITEM_NOTICE } from '../../applications/messages';
import {
  ApplicationDates,
  ApplicationDetails,
} from '../../components/applications/ApplicationDetails';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { jobPath } from '../../jobs/paths';
import type { AppLocationState } from '../../navigation/locationState';
import type { CandidateApplication } from '../../types/application';
import styles from './CandidateApplicationItem.module.css';

interface CandidateApplicationItemProps {
  application: CandidateApplication;
  /** The current page, to return to from the job's details. */
  returnTo: string;
}

/**
 * One of the candidate's applications: the job, the submission date and the
 * current status. A closed job is no longer public, so its title is not a link.
 */
export function CandidateApplicationItem({ application, returnTo }: CandidateApplicationItemProps) {
  const titleId = useId();
  const linkState: AppLocationState = { from: returnTo };
  const isJobClosed = application.jobStatus === 'Closed';

  return (
    <article className={styles.item} aria-labelledby={titleId}>
      <div className={styles.header}>
        <div className={styles.job}>
          <h3 id={titleId} className={styles.title}>
            {isJobClosed ? (
              application.jobTitle
            ) : (
              <Link to={jobPath(application.jobId)} state={linkState}>
                {application.jobTitle}
              </Link>
            )}
          </h3>
          <p className={styles.company}>{application.companyName}</p>
        </div>
        <ApplicationStatusBadge status={application.status} />
      </div>

      <p>{CANDIDATE_STATUS_DESCRIPTIONS[application.status]}</p>
      <ApplicationDates application={application} />
      {isJobClosed && <p className={styles.closedNotice}>{CLOSED_JOB_ITEM_NOTICE}</p>}

      <details className={styles.disclosure}>
        <summary className={styles.summary}>Your cover letter and résumé</summary>
        <div className={styles.sent}>
          <ApplicationDetails application={application} />
        </div>
      </details>
    </article>
  );
}
