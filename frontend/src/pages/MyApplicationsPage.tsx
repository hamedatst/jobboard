import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { APPLICATIONS_PAGE_SIZE, fetchMyApplications } from '../api/applications';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { SearchIcon } from '../components/ui/icons';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { StatusBadge } from '../components/ui/StatusBadge';
import { APPLICATION_STATUS_TONES } from '../features/applications/applicationStatus';
import { ResumeLink } from '../features/applications/ResumeLink';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { isUnauthenticated } from '../features/jobs/jobErrors';
import { formatDate } from '../features/jobs/jobOptions';
import { readPageNumber } from '../features/jobs/jobSearchParams';
import { LoadFailure } from '../features/jobs/LoadFailure';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import type { CandidateApplication } from '../types/applications';
import styles from './MyApplicationsPage.module.css';

function ApplicationItem({ application }: { application: CandidateApplication }) {
  const jobIsOpen = application.jobStatus === 'Published';

  return (
    <li className={styles.item}>
      <div className={styles.itemHeading}>
        <h3 className={styles.itemTitle}>
          {jobIsOpen ? (
            <Link to={`/jobs/${String(application.jobId)}`}>{application.jobTitle}</Link>
          ) : (
            application.jobTitle
          )}
        </h3>
        <p className={styles.status}>
          <span className="visually-hidden">Application status: </span>
          <StatusBadge
            tone={APPLICATION_STATUS_TONES[application.status]}
            label={application.status}
          />
        </p>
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
    </li>
  );
}

function MyApplications({ session }: { session: ActiveSession }) {
  const [params] = useSearchParams();
  const page = readPageNumber(params.get('page'));
  const { accessToken, expireSession, user } = session;
  const { state, retry } = useRemoteData(`${String(user.id)}:${String(page)}`, (signal) =>
    fetchMyApplications(accessToken, page, signal),
  );

  const loadFailedForAuth = state.status === 'error' && isUnauthenticated(state.error);
  useEffect(() => {
    if (loadFailedForAuth) {
      expireSession();
    }
  }, [loadFailedForAuth, expireSession]);

  if (state.status === 'loading' || loadFailedForAuth) {
    return <LoadingState label="Loading your applications…" />;
  }
  if (state.status === 'error') {
    return <LoadFailure error={state.error} onRetry={retry} />;
  }
  const { items, total } = state.data;
  if (items.length === 0) {
    return (
      <Card className={styles.empty}>
        {total === 0 ? (
          <>
            <h2 className={styles.emptyTitle}>You have not applied for any jobs yet</h2>
            <p>Find a job you like and apply with a short cover letter.</p>
            <ButtonLink to="/jobs" icon={<SearchIcon />}>
              Browse jobs
            </ButtonLink>
          </>
        ) : (
          <>
            <h2 className={styles.emptyTitle}>There are no applications on this page</h2>
            <ButtonLink to="/applications">Go to the first page</ButtonLink>
          </>
        )}
      </Card>
    );
  }

  return (
    <section aria-labelledby="applications-heading" className={styles.listSection}>
      <h2 id="applications-heading" className={styles.listTitle}>
        Your applications <span className={styles.count}>({total})</span>
      </h2>
      <ul className={styles.list}>
        {items.map((application) => (
          <ApplicationItem key={application.id} application={application} />
        ))}
      </ul>
      <Pagination
        label="Your applications pages"
        page={page}
        totalPages={Math.ceil(total / APPLICATIONS_PAGE_SIZE)}
        pageLink={(target) => ({ search: target > 1 ? `?page=${String(target)}` : '' })}
      />
    </section>
  );
}

/** Candidate applications dashboard: job title, submission date, and current status. */
export function MyApplicationsPage() {
  useDocumentTitle('My applications');
  const session = useSession();
  if (session === null) {
    return null;
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="My applications"
        description="The jobs you applied for and the current status of each application."
      />
      <MyApplications session={session} />
    </div>
  );
}
