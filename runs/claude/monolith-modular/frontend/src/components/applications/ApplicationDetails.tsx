import type { Application } from '../../types/application';
import { formatDate } from '../../utils/format';
import styles from './ApplicationDetails.module.css';
import { ResumeLink } from './ResumeLink';

type Submitted = Pick<Application, 'coverLetter' | 'resumeUrl'>;
type Dated = Pick<Application, 'createdAt' | 'updatedAt'>;

/** What the candidate submitted: the full cover letter and the optional résumé link. */
export function ApplicationDetails({ application }: { application: Submitted }) {
  return (
    <dl className={styles.details}>
      <div>
        <dt>Cover letter</dt>
        <dd className={styles.letter}>{application.coverLetter}</dd>
      </div>
      <div>
        <dt>Résumé</dt>
        <dd>
          {application.resumeUrl ? (
            <ResumeLink url={application.resumeUrl} />
          ) : (
            <span className={styles.none}>No résumé link provided.</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** "Applied Dec 10, 2026 · status updated Dec 24, 2026" (the latter once the status changed). */
export function ApplicationDates({ application }: { application: Dated }) {
  const statusChanged = application.updatedAt !== application.createdAt;
  return (
    <p className={styles.dates}>
      Applied <time dateTime={application.createdAt}>{formatDate(application.createdAt)}</time>
      {statusChanged && (
        <>
          <span aria-hidden="true"> · </span>
          <span className="visually-hidden">, </span>
          status updated{' '}
          <time dateTime={application.updatedAt}>{formatDate(application.updatedAt)}</time>
        </>
      )}
    </p>
  );
}
