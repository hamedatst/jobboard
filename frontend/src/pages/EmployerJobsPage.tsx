import { useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { fetchEmployerJobs, updateJob } from '../api/jobsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginatedList } from '../components/ui/PaginatedList';
import { BriefcaseIcon, PlusIcon } from '../components/ui/icons';
import { useAccessToken } from '../features/auth/useAccessToken';
import { EmployerJobCard } from '../features/jobs/EmployerJobCard';
import { type JobNotice, NEW_JOB_PATH } from '../features/jobs/jobNavigation';
import { useJobNotice } from '../features/jobs/useJobNotice';
import { useResource } from '../hooks/useResource';
import type { Job, JobStatus } from '../types/jobs';
import type { Page } from '../types/pagination';
import { listSummary, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './ListPage.module.css';

/** Jobs saved on this page since it was loaded, layered over the loaded page. */
interface SavedJobs {
  page: Page<Job>;
  jobs: ReadonlyMap<number, Job>;
}

/** The employer's job management dashboard: all of their jobs, published and closed. */
export function EmployerJobsPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = parsePageParam(searchParams.get('page'));
  const { accessToken, handleAuthError } = useAccessToken();
  const { state, retry } = useResource(
    `${page}|${accessToken ?? ''}`,
    (signal) => fetchEmployerJobs(page, { accessToken, signal }),
    { onError: handleAuthError },
  );
  const [saved, setSaved] = useState<SavedJobs | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const { notice, dismissNotice } = useJobNotice();

  const loaded = state.status === 'success' ? state.data : null;
  const from = `${location.pathname}${location.search}`;
  const savedJobs = saved?.page === loaded ? saved.jobs : null;

  /** The user replaced the list (another page, retry): keep keyboard focus on the list. */
  function focusList() {
    dismissNotice();
    listHeading.current?.focus();
  }

  async function changeStatus(job: Job, status: JobStatus) {
    try {
      const updated = await updateJob(job.id, { status }, accessToken);
      if (loaded) {
        setSaved((current) => ({
          page: loaded,
          jobs: new Map(current?.page === loaded ? current.jobs : []).set(updated.id, updated),
        }));
      }
    } catch (error) {
      handleAuthError(error);
      throw error;
    }
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle('Your job postings')}</title>
      <PageHeader
        title="Your job postings"
        description="Publish openings, keep them up to date and close them once they’re filled."
        actions={
          <ButtonLink to={NEW_JOB_PATH}>
            <PlusIcon className={styles.icon} />
            Post a job
          </ButtonLink>
        }
      />
      {notice && <SavedNotice notice={notice} />}

      <section className={styles.list} aria-labelledby="employer-jobs-title">
        <div className={styles.listHeader}>
          <h2 id="employer-jobs-title" ref={listHeading} tabIndex={-1} className={styles.title}>
            All postings
          </h2>
          <p role="status" className={styles.summary}>
            {loaded && listSummary(loaded, 'job posting', 'job postings')}
          </p>
        </div>
        <PaginatedList
          state={state}
          loadingLabel="Loading your jobs…"
          errorTitle="We couldn’t load your jobs"
          onRetry={() => {
            retry();
            focusList();
          }}
          emptyState={
            <EmptyState
              headingLevel="h3"
              icon={<BriefcaseIcon />}
              title="You haven’t posted any jobs yet"
              description="Publish your first opening and it will appear in job search right away."
              action={<ButtonLink to={NEW_JOB_PATH}>Post your first job</ButtonLink>}
            />
          }
          itemsNoun="jobs"
          icon={<BriefcaseIcon />}
          paginationLabel="Job postings pages"
          onNavigate={focusList}
          itemKey={(job) => job.id}
          renderItem={(job) => (
            <EmployerJobCard
              job={savedJobs?.get(job.id) ?? job}
              from={from}
              onStatusChange={changeStatus}
            />
          )}
        />
      </section>
    </div>
  );
}

function SavedNotice({ notice }: { notice: JobNotice }) {
  return notice.kind === 'created' ? (
    <Alert tone="success" title="Job published">
      “{notice.title}” is now visible in job search.
    </Alert>
  ) : (
    <Alert tone="success" title="Changes saved">
      Your changes to “{notice.title}” were saved.
    </Alert>
  );
}
