import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';

import { searchJobs } from '../../api/jobs';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { JobSearchForm } from '../../components/jobs/JobSearchForm';
import { useApiResource } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { jobSearchParams, jobSearchPath, readJobSearch } from '../../jobs/searchParams';
import { pathOf } from '../../navigation/locationState';
import pageStyles from '../Page.module.css';
import { JobSearchResults } from './JobSearchResults';

/**
 * Public job listings and search (SRS "Public listings and search"). The
 * search is kept in the URL; invalid parameters are replaced by their defaults.
 */
export function JobSearchPage() {
  useDocumentTitle('Find jobs');
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const search = readJobSearch(searchParams);
  const canonicalQuery = jobSearchParams(search).toString();
  const jobs = useApiResource(canonicalQuery, (signal) =>
    searchJobs(search.filters, search.page, signal),
  );

  if (searchParams.toString() !== canonicalQuery) {
    return <Navigate to={jobSearchPath(search)} replace />;
  }

  const filtersKey = jobSearchParams({ ...search, page: 1 }).toString();

  return (
    <Container className={pageStyles.page}>
      <PageHeader
        title="Find jobs"
        description="Search published openings by job title or company, and narrow the results by location, work mode and employment type."
      />
      <JobSearchForm
        // A new search in the URL (e.g. back navigation) resets the form.
        key={filtersKey}
        filters={search.filters}
        onSearch={(filters) => {
          void navigate(jobSearchPath({ filters, page: 1 }));
        }}
      />
      <JobSearchResults
        search={search}
        searchKey={canonicalQuery}
        state={jobs.state}
        onRetry={jobs.reload}
        returnTo={pathOf(location)}
      />
    </Container>
  );
}
