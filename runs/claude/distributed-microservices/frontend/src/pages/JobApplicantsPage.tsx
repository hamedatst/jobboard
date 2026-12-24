import { useLocation, useSearchParams } from 'react-router';

import { fetchJobApplicants, updateApplicationStatus } from '../api/applicationsApi';
import { jobPath } from '../app/paths';
import { PageHeader } from '../components/layout/PageHeader';
import { Alert } from '../components/ui/Alert';
import { BackLink } from '../components/ui/BackLink';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { ListSection } from '../components/ui/ListSection';
import { UsersIcon } from '../components/ui/icons';
import { ApplicantCard } from '../features/applications/ApplicantCard';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useAuth } from '../features/auth/useAuth';
import { useAuthorizedResource } from '../features/auth/useAuthorizedResource';
import { JobLoader } from '../features/jobs/JobLoader';
import { JobStatusBadge } from '../features/jobs/JobStatusBadge';
import { NotYourJob } from '../features/jobs/NotYourJob';
import { type JobNavigationState, readDashboardLink } from '../features/jobs/jobNavigation';
import { isJobOwner } from '../features/jobs/jobOwnership';
import { useFocusTarget } from '../hooks/useFocusTarget';
import type { Applicant, ApplicationStatus } from '../types/applications';
import type { Job } from '../types/jobs';
import { listSummary, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './ListPage.module.css';

/** The applicants of one of the employer's jobs, where they review and update applications. */
export function JobApplicantsPage() {
  const { user } = useAuth();
  return (
    <JobLoader>
      {(job) =>
        // The API enforces ownership as well; this avoids a page that could only fail.
        isJobOwner(user, job) ? (
          <JobApplicants job={job} />
        ) : (
          <NotYourJob
            title="You can’t view these applicants"
            description="Only the employer who posted a job can see and review its applications."
          />
        )
      }
    </JobLoader>
  );
}

function JobApplicants({ job }: { job: Job }) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = parsePageParam(searchParams.get('page'));
  const { authorizedRequest } = useAccessToken();
  const applicants = useAuthorizedResource(`applicants|${job.id}|${page}`, (context) =>
    fetchJobApplicants(job.id, page, context),
  );
  const [listHeading, focusList] = useFocusTarget<HTMLHeadingElement>();
  const navigationState: JobNavigationState = { from: `${location.pathname}${location.search}` };
  // Kept while paging through the applicants, so "Back to your jobs" keeps its target.
  const dashboardLink = readDashboardLink(location.state);
  const pageState: JobNavigationState = { from: dashboardLink };

  async function changeStatus(applicant: Applicant, status: ApplicationStatus) {
    const updated = await authorizedRequest((accessToken) =>
      updateApplicationStatus(applicant.id, status, accessToken),
    );
    // Show the saved status without reloading the list (and losing the user's place).
    applicants.update((loaded) => ({
      ...loaded,
      items: loaded.items.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
    }));
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle(`Applicants for ${job.title}`)}</title>
      <PageHeader
        back={<BackLink to={dashboardLink}>Back to your jobs</BackLink>}
        title={`Applicants for ${job.title}`}
        description={
          <span className={styles.meta}>
            <span>
              {job.companyName} · {job.location}
            </span>
            <JobStatusBadge status={job.status} />
          </span>
        }
        actions={
          <ButtonLink to={jobPath(job.id)} state={navigationState} variant="secondary">
            View job posting
          </ButtonLink>
        }
      />
      {job.status === 'Closed' && (
        <Alert tone="info" title="This job is closed">
          It no longer accepts applications, but you can still review the ones it received.
        </Alert>
      )}

      <ListSection
        title="All applicants"
        summarize={(loaded) => listSummary(loaded, 'applicant', 'applicants')}
        headingRef={listHeading}
        state={applicants.state}
        loadingLabel="Loading applicants…"
        errorTitle="We couldn’t load the applicants"
        onRetry={applicants.retry}
        emptyState={
          <EmptyState
            headingLevel="h3"
            icon={<UsersIcon />}
            title="No applications yet"
            description={
              job.status === 'Published'
                ? 'Applications appear here as soon as candidates apply.'
                : 'This job was closed before anyone applied.'
            }
          />
        }
        itemsNoun="applicants"
        icon={<UsersIcon />}
        paginationLabel="Applicant pages"
        linkState={pageState}
        onNavigate={focusList}
        itemKey={(applicant) => applicant.id}
        renderItem={(applicant) => (
          <ApplicantCard applicant={applicant} onStatusChange={changeStatus} />
        )}
      />
    </div>
  );
}
