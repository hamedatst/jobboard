import type { Ref } from 'react';
import { Link, type To } from 'react-router';

import { HOME_PATH } from '../../app/paths';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListSection } from '../../components/ui/ListSection';
import { SearchIcon } from '../../components/ui/icons';
import type { ResourceState } from '../../hooks/useResource';
import type { Job } from '../../types/jobs';
import type { Page } from '../../types/pagination';
import { pageRange } from '../../utils/pagination';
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
    <ListSection
      title={isFiltered ? 'Search results' : 'Latest jobs'}
      summarize={resultSummary}
      headingRef={headingRef}
      actions={
        isFiltered && (
          <Link
            to={HOME_PATH}
            preventScrollReset
            className={styles.clear}
            onClick={onResultsChange}
          >
            Clear search
          </Link>
        )
      }
      state={state}
      loadingLabel="Loading jobs…"
      errorTitle="We couldn’t load jobs"
      onRetry={retry}
      emptyState={
        isFiltered ? (
          <EmptyState
            headingLevel="h3"
            icon={<SearchIcon />}
            title="No jobs match your search"
            description="Try other keywords, check the spelling or remove some filters."
            action={
              <ButtonLink to={HOME_PATH} preventScrollReset onClick={onResultsChange}>
                Show all jobs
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
        )
      }
      itemsNoun="results"
      icon={<SearchIcon />}
      paginationLabel="Search results pages"
      onNavigate={onResultsChange}
      linkToPage={linkToPage}
      layout="grid"
      itemKey={(job) => job.id}
      renderItem={(job) => <JobCard job={job} from={listUrl} />}
    />
  );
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
