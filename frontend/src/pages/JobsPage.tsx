import { useEffect, useId, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { jobSearchQuery, searchJobs, JOBS_PAGE_SIZE } from '../api/jobs';
import { SectionLoadFailure } from '../components/feedback/LoadFailure';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { SearchIcon } from '../components/ui/icons';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { StatePanel } from '../components/ui/StatePanel';
import { JobCard } from '../features/jobs/JobCard';
import { JobSearchForm } from '../features/jobs/JobSearchForm';
import {
  hasActiveFilters,
  jobSearchToParams,
  readJobSearch,
} from '../features/jobs/jobSearchParams';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import { formatNumber } from '../lib/format';
import { pageCount } from '../lib/pagination';
import type { JobPage, JobSearch } from '../types/jobs';
import styles from './JobsPage.module.css';

function resultSummary({ total, page, pageSize, items }: JobPage): string {
  if (total === 0) {
    return 'No jobs found';
  }
  const noun = total === 1 ? 'job' : 'jobs';
  if (items.length === 0) {
    return `${formatNumber(total)} ${noun} found`;
  }
  const first = (page - 1) * pageSize + 1;
  const last = first + items.length - 1;
  return `Showing ${formatNumber(first)}–${formatNumber(last)} of ${formatNumber(total)} ${noun}`;
}

/** The empty states of the results; their headings sit below "Search results" (h2). */
function NoResults({ search, total }: { search: JobSearch; total: number }) {
  if (total > 0) {
    return (
      <StatePanel
        icon={<SearchIcon />}
        headingLevel={3}
        title="There are no more results on this page"
        description={<p>The list may have changed since the link was created.</p>}
        actions={
          <ButtonLink to={{ search: jobSearchToParams({ ...search, page: 1 }).toString() }}>
            Go to the first page
          </ButtonLink>
        }
      />
    );
  }
  return hasActiveFilters(search) ? (
    <StatePanel
      icon={<SearchIcon />}
      headingLevel={3}
      title="No jobs match your search"
      description={<p>Try different words, a broader location, or fewer filters.</p>}
      actions={
        <ButtonLink to="/jobs" variant="secondary">
          Clear filters
        </ButtonLink>
      }
    />
  ) : (
    <StatePanel
      icon={<SearchIcon />}
      headingLevel={3}
      title="No jobs have been published yet"
      description={
        <p>New opportunities appear here as soon as employers publish them. Check back soon.</p>
      }
    />
  );
}

/** Public job listings with search, filters, and pagination; the search lives in the URL. */
export function JobsPage() {
  useDocumentTitle('Find jobs');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const search = readJobSearch(params);
  const key = jobSearchQuery(search);
  const { state, retry } = useRemoteData(key, (signal) => searchJobs(search, signal));
  const headingId = useId();
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);

  // After a new search or another page of results, start reading at the results heading. The
  // search form is recreated for the new search, so the button that was used no longer exists.
  const previousKey = useRef(key);
  useEffect(() => {
    if (previousKey.current !== key) {
      previousKey.current = key;
      resultsHeadingRef.current?.focus();
    }
  }, [key]);

  function runSearch(next: JobSearch): void {
    const query = jobSearchToParams(next).toString();
    void navigate({ search: query ? `?${query}` : '' });
  }

  const totalPages = state.status === 'success' ? pageCount(state.data.total, JOBS_PAGE_SIZE) : 0;

  return (
    <div className={styles.page}>
      <PageHeader
        title="Find jobs"
        description="Browse published opportunities. Search by job title or company and narrow the results with filters."
      />
      <Card>
        <JobSearchForm key={key} search={search} onSearch={runSearch} />
      </Card>

      <section aria-labelledby={headingId} className={styles.results}>
        <div className={styles.resultsHeader}>
          <h2 id={headingId} ref={resultsHeadingRef} tabIndex={-1} className={styles.resultsTitle}>
            Search results
          </h2>
          <p role="status" className={styles.summary}>
            {state.status === 'success' ? resultSummary(state.data) : null}
          </p>
        </div>

        {state.status === 'loading' ? <LoadingState label="Loading jobs…" /> : null}
        {state.status === 'error' ? (
          <SectionLoadFailure
            error={state.error}
            onRetry={() => {
              resultsHeadingRef.current?.focus();
              retry();
            }}
            headingLevel={3}
          />
        ) : null}
        {state.status === 'success' ? (
          state.data.items.length === 0 ? (
            <NoResults search={search} total={state.data.total} />
          ) : (
            <>
              <ol className={styles.list}>
                {state.data.items.map((job) => (
                  <li key={job.id}>
                    <JobCard job={job} returnSearch={location.search} />
                  </li>
                ))}
              </ol>
              <Pagination
                label="Search results pages"
                page={search.page}
                totalPages={totalPages}
                pageLink={(page) => {
                  const query = jobSearchToParams({ ...search, page }).toString();
                  return { search: query ? `?${query}` : '' };
                }}
              />
            </>
          )
        ) : null}
      </section>
    </div>
  );
}
