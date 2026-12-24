import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { searchJobs, searchQuery } from '../api/jobsApi';
import { JobSearchForm } from '../features/jobs/JobSearchForm';
import { JobSearchResults } from '../features/jobs/JobSearchResults';
import { hasCriteria, readJobSearch, searchTitle } from '../features/jobs/jobSearchParams';
import { useFocusTarget } from '../hooks/useFocusTarget';
import { useResource } from '../hooks/useResource';
import type { JobSearch } from '../types/jobs';
import { pageTitle } from '../utils/pageTitle';
import styles from './JobSearchPage.module.css';

/**
 * Public job listings and search (the home page). The criteria live in the URL, so searches
 * can be bookmarked and shared, and Back/Forward move between them.
 */
export function JobSearchPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const search = readJobSearch(searchParams);
  const query = searchQuery(search);
  const { state, retry } = useResource(query, (signal) => searchJobs(search, signal));
  const [resultsHeading, focusResults] = useFocusTarget<HTMLHeadingElement>();

  function runSearch(next: JobSearch) {
    void navigate({ search: searchQuery(next) });
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle(searchTitle(search))}</title>
      <section className={styles.hero} aria-labelledby="job-search-title">
        <div className={styles.intro}>
          <h1 id="job-search-title" className={styles.title}>
            Find your next job
          </h1>
          <p className={styles.lead}>
            Search openings by job title or company, then narrow them down by location, work mode
            and employment type.
          </p>
        </div>
        <JobSearchForm search={search} onSearch={runSearch} />
      </section>
      <JobSearchResults
        state={state}
        isFiltered={hasCriteria(search)}
        listUrl={`${location.pathname}${location.search}`}
        linkToPage={(page) => ({ search: searchQuery({ ...search, page }) })}
        retry={retry}
        headingRef={resultsHeading}
        onResultsChange={focusResults}
      />
    </div>
  );
}
