import { useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';

import { fetchJobApplicants, updateApplicationStatus } from '../api/applicationsApi';
import { ApiError, errorMessage } from '../api/httpClient';
import { fetchJob } from '../api/jobsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { Alert } from '../components/ui/Alert';
import { BackLink } from '../components/ui/BackLink';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingIndicator } from '../components/ui/LoadingIndicator';
import { PaginatedList } from '../components/ui/PaginatedList';
import { AlertTriangleIcon, UsersIcon } from '../components/ui/icons';
import { ApplicantCard } from '../features/applications/ApplicantCard';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useAuth } from '../features/auth/useAuth';
import { JobStatusBadge } from '../features/jobs/JobStatusBadge';
import { JobUnavailable } from '../features/jobs/JobUnavailable';
import {
  EMPLOYER_JOBS_PATH,
  type JobNavigationState,
  jobPath,
  parseJobId,
} from '../features/jobs/jobNavigation';
import { useResource } from '../hooks/useResource';
import type { Applicant, ApplicationStatus } from '../types/applications';
import type { Job } from '../types/jobs';
import type { Page } from '../types/pagination';
import { focusMainContent } from '../utils/focus';
import { listSummary, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './ListPage.module.css';

/** Applications saved on this page since it was loaded, layered over the loaded page. */
interface SavedApplicants {
  page: Page<Applicant>;
  applicants: ReadonlyMap<number, Applicant>;
}

/** The applicants of one of the employer's jobs, where they review and update applications. */
export function JobApplicantsPage() {
  const id = parseJobId(useParams().jobId);
  return id === null ? <JobUnavailable /> : <JobApplicantsLoader key={id} jobId={id} />;
}

function JobApplicantsLoader({ jobId }: { jobId: number }) {
  const { user } = useAuth();
  const { accessToken, handleAuthError } = useAccessToken();
  const { state, retry } = useResource(
    `${jobId}|${accessToken ?? ''}`,
    (signal) => fetchJob(jobId, { accessToken, signal }),
    { onError: handleAuthError },
  );

  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label="Loading job…" />;
    case 'error':
      if (state.error instanceof ApiError && state.error.status === 404) {
        return <JobUnavailable />;
      }
      return (
        <>
          <title>{pageTitle('Applicants unavailable')}</title>
          <EmptyState
            headingLevel="h1"
            icon={<AlertTriangleIcon />}
            title="We couldn’t load this job"
            description={errorMessage(state.error)}
            action={
              <Button
                onClick={() => {
                  focusMainContent();
                  retry();
                }}
              >
                Try again
              </Button>
            }
          />
        </>
      );
    case 'success':
      // The API enforces ownership as well; this avoids a page that could only fail.
      return state.data.employerId === user?.id ? (
        <JobApplicants job={state.data} />
      ) : (
        <NotYourApplicants />
      );
  }
}

function JobApplicants({ job }: { job: Job }) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = parsePageParam(searchParams.get('page'));
  const { accessToken, handleAuthError } = useAccessToken();
  const { state, retry } = useResource(
    `${job.id}|${page}|${accessToken ?? ''}`,
    (signal) => fetchJobApplicants(job.id, page, { accessToken, signal }),
    { onError: handleAuthError },
  );
  const [saved, setSaved] = useState<SavedApplicants | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);

  const loaded = state.status === 'success' ? state.data : null;
  const savedApplicants = saved?.page === loaded ? saved.applicants : null;
  const navigationState: JobNavigationState = { from: `${location.pathname}${location.search}` };

  /** The user replaced the list (another page, retry): keep keyboard focus on the list. */
  function focusList() {
    listHeading.current?.focus();
  }

  async function changeStatus(applicant: Applicant, status: ApplicationStatus) {
    try {
      const updated = await updateApplicationStatus(applicant.id, status, accessToken);
      if (loaded) {
        setSaved((current) => ({
          page: loaded,
          applicants: new Map(current?.page === loaded ? current.applicants : []).set(updated.id, {
            ...applicant,
            ...updated,
          }),
        }));
      }
    } catch (error) {
      handleAuthError(error);
      throw error;
    }
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle(`Applicants for ${job.title}`)}</title>
      <PageHeader
        back={<BackLink to={EMPLOYER_JOBS_PATH}>Back to your jobs</BackLink>}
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

      <section className={styles.list} aria-labelledby="applicants-title">
        <div className={styles.listHeader}>
          <h2 id="applicants-title" ref={listHeading} tabIndex={-1} className={styles.title}>
            All applicants
          </h2>
          <p role="status" className={styles.summary}>
            {loaded && listSummary(loaded, 'applicant', 'applicants')}
          </p>
        </div>
        <PaginatedList
          state={state}
          loadingLabel="Loading applicants…"
          errorTitle="We couldn’t load the applicants"
          onRetry={() => {
            retry();
            focusList();
          }}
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
          onNavigate={focusList}
          itemKey={(applicant) => applicant.id}
          renderItem={(applicant) => (
            <ApplicantCard
              applicant={savedApplicants?.get(applicant.id) ?? applicant}
              onStatusChange={changeStatus}
            />
          )}
        />
      </section>
    </div>
  );
}

function NotYourApplicants() {
  return (
    <>
      <title>{pageTitle('Access denied')}</title>
      <EmptyState
        headingLevel="h1"
        icon={<AlertTriangleIcon />}
        title="You can’t view these applicants"
        description="Only the employer who posted a job can see and review its applications."
        action={<ButtonLink to={EMPLOYER_JOBS_PATH}>Go to your jobs</ButtonLink>}
      />
    </>
  );
}
