import { useRef, useState } from 'react';
import { type To, useLocation, useSearchParams } from 'react-router';

import { errorMessage } from '../api/httpClient';
import { fetchEmployerJobs, updateJob } from '../api/jobsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingIndicator } from '../components/ui/LoadingIndicator';
import { Pagination } from '../components/ui/Pagination';
import { RetryAlert } from '../components/ui/RetryAlert';
import { BriefcaseIcon, PlusIcon } from '../components/ui/icons';
import { useAccessToken } from '../features/auth/useAccessToken';
import { EmployerJobCard } from '../features/jobs/EmployerJobCard';
import { type JobNotice, NEW_JOB_PATH } from '../features/jobs/jobNavigation';
import { useJobNotice } from '../features/jobs/useJobNotice';
import { type ResourceState, useResource } from '../hooks/useResource';
import type { Job, JobStatus, Page } from '../types/jobs';
import { pageCount, pageRange, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './EmployerJobsPage.module.css';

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

      <section className={styles.jobs} aria-labelledby="employer-jobs-title">
        <div className={styles.listHeader}>
          <h2 id="employer-jobs-title" ref={listHeading} tabIndex={-1} className={styles.title}>
            All postings
          </h2>
          <p role="status" className={styles.summary}>
            {loaded && listSummary(loaded)}
          </p>
        </div>
        <JobList
          state={state}
          from={`${location.pathname}${location.search}`}
          savedJobs={savedJobs}
          retry={() => {
            retry();
            focusList();
          }}
          onStatusChange={changeStatus}
          onListChange={focusList}
        />
      </section>
    </div>
  );
}

interface JobListProps {
  state: ResourceState<Page<Job>>;
  from: string;
  savedJobs: ReadonlyMap<number, Job> | null;
  retry: () => void;
  onStatusChange: (job: Job, status: JobStatus) => Promise<void>;
  /** Called when the user replaces the list (another page); moves focus to the list heading. */
  onListChange: () => void;
}

function JobList({ state, from, savedJobs, retry, onStatusChange, onListChange }: JobListProps) {
  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label="Loading your jobs…" />;
    case 'error':
      return (
        <RetryAlert
          title="We couldn’t load your jobs"
          message={errorMessage(state.error)}
          onRetry={retry}
        />
      );
    case 'success': {
      const { items, page, pageSize, total } = state.data;
      if (total === 0) {
        return (
          <EmptyState
            headingLevel="h3"
            icon={<BriefcaseIcon />}
            title="You haven’t posted any jobs yet"
            description="Publish your first opening and it will appear in job search right away."
            action={<ButtonLink to={NEW_JOB_PATH}>Post your first job</ButtonLink>}
          />
        );
      }
      if (items.length === 0) {
        return (
          <EmptyState
            headingLevel="h3"
            icon={<BriefcaseIcon />}
            title="This page has no jobs"
            description="You have fewer jobs than this page number suggests."
            action={
              <ButtonLink to={pageLink(1)} preventScrollReset onClick={onListChange}>
                Go to the first page
              </ButtonLink>
            }
          />
        );
      }
      return (
        <>
          <ul className={styles.list}>
            {items.map((job) => (
              <li key={job.id}>
                <EmployerJobCard
                  job={savedJobs?.get(job.id) ?? job}
                  from={from}
                  onStatusChange={onStatusChange}
                />
              </li>
            ))}
          </ul>
          <Pagination
            label="Job postings pages"
            page={page}
            pageCount={pageCount(total, pageSize)}
            linkTo={pageLink}
            onNavigate={onListChange}
          />
        </>
      );
    }
  }
}

function pageLink(page: number): To {
  return { search: page > 1 ? `?page=${page}` : '' };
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

function listSummary({ items, page, pageSize, total }: Page<Job>): string {
  const noun = total === 1 ? 'job posting' : 'job postings';
  if (items.length === 0 || items.length === total) {
    return `${total} ${noun}.`;
  }
  const { first, last } = pageRange(page, pageSize, items.length);
  return `Showing ${first}–${last} of ${total} ${noun}.`;
}
