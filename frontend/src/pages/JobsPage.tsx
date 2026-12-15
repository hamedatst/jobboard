import { useEffect, useId, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { jobSearchQuery, searchJobs, JOBS_PAGE_SIZE } from '../api/jobs';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { JobCard } from '../features/jobs/JobCard';
import { JobSearchForm } from '../features/jobs/JobSearchForm';
import {
  hasActiveFilters,
  jobSearchToParams,
  readJobSearch,
} from '../features/jobs/jobSearchParams';
import { LoadFailure } from '../features/jobs/LoadFailure';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRemoteData } from '../hooks/useRemoteData';
import type { JobPage, JobSearch } from '../types/jobs';
import styles from './JobsPage.module.css';

const countFormat = new Intl.NumberFormat('en');

function resultSummary({ total, page, pageSize, items }: JobPage): string {
  if (total === 0) {
    return 'No jobs found';
  }
  const noun = total === 1 ? 'job' : 'jobs';
  if (items.length === 0) {
    return `${countFormat.format(total)} ${noun} found`;
  }
  const first = (page - 1) * pageSize + 1;
  const last = first + items.length - 1;
  return `Showing ${countFormat.format(first)}–${countFormat.format(last)} of ${countFormat.format(total)} ${noun}`;
}

function NoResults({ search, total }: { search: JobSearch; total: number }) {
  if (total > 0) {
    return (
      <Card className={styles.empty}>
        <h3 className={styles.emptyTitle}>There are no more results on this page</h3>
        <p>The list may have changed since the link was created.</p>
        <ButtonLink to={{ search: jobSearchToParams({ ...search, page: 1 }).toString() }}>
          Go to the first page
        </ButtonLink>
      </Card>
    );
  }
  return hasActiveFilters(search) ? (
    <Card className={styles.empty}>
      <h3 className={styles.emptyTitle}>No jobs match your search</h3>
      <p>Try different words, a broader location, or fewer filters.</p>
      <ButtonLink to="/jobs" variant="secondary">
        Clear filters
      </ButtonLink>
    </Card>
  ) : (
    <Card className={styles.empty}>
      <h3 className={styles.emptyTitle}>No jobs have been published yet</h3>
      <p>New opportunities appear here as soon as employers publish them. Check back soon.</p>
    </Card>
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

  // After moving to another page of results, start reading at the results heading.
  const previousPage = useRef(search.page);
  useEffect(() => {
    if (previousPage.current !== search.page) {
      previousPage.current = search.page;
      resultsHeadingRef.current?.focus();
    }
  }, [search.page]);

  function runSearch(next: JobSearch): void {
    const query = jobSearchToParams(next).toString();
    void navigate({ search: query ? `?${query}` : '' });
  }

  const totalPages = state.status === 'success' ? Math.ceil(state.data.total / JOBS_PAGE_SIZE) : 0;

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
        {state.status === 'error' ? <LoadFailure error={state.error} onRetry={retry} /> : null}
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
