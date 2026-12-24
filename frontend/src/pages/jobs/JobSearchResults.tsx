import { EmptyState } from '../../components/feedback/EmptyState';
import { JobCard } from '../../components/jobs/JobCard';
import { PagedListSection } from '../../components/lists/PagedListSection';
import { ButtonLink } from '../../components/ui/ButtonLink';
import type { ResourceState } from '../../hooks/useApiResource';
import {
  JOB_SEARCH_PATH,
  hasActiveFilters,
  jobSearchPath,
  type JobSearch,
} from '../../jobs/searchParams';
import type { Job } from '../../types/job';
import type { Page } from '../../types/page';
import styles from './JobSearchResults.module.css';

interface JobSearchResultsProps {
  search: JobSearch;
  /** Identifies the search; focus moves to the results when it changes. */
  searchKey: string;
  state: ResourceState<Page<Job>>;
  onRetry: () => void;
  /** The current page, to return to from a job's details. */
  returnTo: string;
}

/** The results of a job search as cards, with pagination and empty states. */
export function JobSearchResults({
  search,
  searchKey,
  state,
  onRetry,
  returnTo,
}: JobSearchResultsProps) {
  const filtered = hasActiveFilters(search.filters);

  return (
    <PagedListSection
      title={filtered ? 'Search results' : 'Latest jobs'}
      focusKey={searchKey}
      state={state}
      onRetry={onRetry}
      noun={{ singular: 'job', plural: 'jobs' }}
      requestedPage={search.page}
      pathForPage={(page) => jobSearchPath({ ...search, page })}
      paginationLabel="Search results pages"
      renderItems={(jobs) => (
        <ul className={styles.list}>
          {jobs.map((job) => (
            <li key={job.id}>
              <JobCard job={job} returnTo={returnTo} />
            </li>
          ))}
        </ul>
      )}
      empty={
        filtered ? (
          <EmptyState
            headingLevel={3}
            title="No jobs match your search"
            description="Try other keywords, check the spelling of the location, or remove some filters."
            action={<ButtonLink to={JOB_SEARCH_PATH}>Clear search and filters</ButtonLink>}
          />
        ) : (
          <EmptyState
            headingLevel={3}
            title="No jobs have been published yet"
            description="New openings appear here as soon as employers publish them. Please check back soon."
          />
        )
      }
    />
  );
}
