import type { Ref } from 'react';
import type { To } from 'react-router';

import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingIndicator } from '../../components/ui/LoadingIndicator';
import { Pagination } from '../../components/ui/Pagination';
import { RetryAlert } from '../../components/ui/RetryAlert';
import { SearchIcon } from '../../components/ui/icons';
import type { ResourceState } from '../../hooks/useResource';
import { errorMessage } from '../../api/httpClient';
import type { Job } from '../../types/jobs';
import type { Page } from '../../types/pagination';
import { pageCount, pageRange } from '../../utils/pagination';
import { JobCard } from './JobCard';
import styles from './JobSearchResults.module.css';

interface JobSearchResultsProps {
  state: ResourceState<Page<Job>>;
  /** Whether keywords or filters narrow the results. */
  isFiltered: boolean;
  /** The current list URL (path and query), for the job pages' back link. */
  listUrl: string;
  linkToPage: (page: number) => To;
  retry: () => void;
  /** Receives focus when the user replaces the results (another page, cleared search, retry). */
  headingRef: Ref<HTMLHeadingElement>;
  /** Called when the user replaces the results; moves focus to the results heading. */
  onResultsChange: () => void;
}

/** The results section of the job search: a summary, the job cards and pagination. */
export function JobSearchResults({
  state,
  isFiltered,
  listUrl,
  linkToPage,
  retry,
  headingRef,
  onResultsChange,
}: JobSearchResultsProps) {
  return (
    <section className={styles.results} aria-labelledby="job-results-title">
      <div className={styles.header}>
        <h2 id="job-results-title" ref={headingRef} tabIndex={-1} className={styles.title}>
          {isFiltered ? 'Search results' : 'Latest jobs'}
        </h2>
        {/* A persistent live region, so screen readers announce each new result count. */}
        <p role="status" className={styles.summary}>
          {state.status === 'success' && resultSummary(state.data)}
        </p>
      </div>
      <ResultsBody
        state={state}
        isFiltered={isFiltered}
        listUrl={listUrl}
        linkToPage={linkToPage}
        retry={() => {
          retry();
          onResultsChange();
        }}
        onResultsChange={onResultsChange}
      />
    </section>
  );
}

function ResultsBody({
  state,
  isFiltered,
  listUrl,
  linkToPage,
  retry,
  onResultsChange,
}: Omit<JobSearchResultsProps, 'headingRef'>) {
  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label="Loading jobs…" />;
    case 'error':
      return (
        <RetryAlert
          title="We couldn’t load jobs"
          message={errorMessage(state.error)}
          onRetry={retry}
        />
      );
    case 'success': {
      const { items, page, pageSize, total } = state.data;
      if (total === 0) {
        return isFiltered ? (
          <EmptyState
            headingLevel="h3"
            icon={<SearchIcon />}
            title="No jobs match your search"
            description="Try other keywords, check the spelling or remove some filters."
            action={
              <ButtonLink to="/" preventScrollReset onClick={onResultsChange}>
                Clear search
              </ButtonLink>
            }
          />
        ) : (
          <EmptyState
            headingLevel="h3"
            icon={<SearchIcon />}
            title="No jobs have been published yet"
            description="New openings appear here as soon as employers publish them."
          />
        );
      }
      if (items.length === 0) {
        return (
          <EmptyState
            headingLevel="h3"
            icon={<SearchIcon />}
            title="This page has no results"
            description="There are fewer results than this page number suggests."
            action={
              <ButtonLink to={linkToPage(1)} preventScrollReset onClick={onResultsChange}>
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
                <JobCard job={job} from={listUrl} />
              </li>
            ))}
          </ul>
          <Pagination
            label="Search results pages"
            page={page}
            pageCount={pageCount(total, pageSize)}
            linkTo={linkToPage}
            onNavigate={onResultsChange}
          />
        </>
      );
    }
  }
}

function resultSummary({ items, page, pageSize, total }: Page<Job>): string {
  const noun = total === 1 ? 'job' : 'jobs';
  if (total === 0) {
    return 'No jobs found.';
  }
  if (items.length === 0 || items.length === total) {
    return `${total} ${noun} found.`;
  }
  const { first, last } = pageRange(page, pageSize, items.length);
  return `Showing ${first}–${last} of ${total} ${noun}.`;
}
