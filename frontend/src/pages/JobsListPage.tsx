import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { searchPublicJobs } from '../api/jobs';
import { JobCard } from '../components/jobs/JobCard';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type JobListResponse,
  type WorkMode,
} from '../types/jobs';

const DEFAULT_PAGE_SIZE = 10;
export const LAST_JOBS_LIST_URL_KEY = 'jobboard_last_jobs_list_url';

function parseWorkMode(value: string | null): WorkMode | '' {
  if (value && (WORK_MODES as readonly string[]).includes(value)) {
    return value as WorkMode;
  }
  return '';
}

function parseEmploymentType(value: string | null): EmploymentType | '' {
  if (value && (EMPLOYMENT_TYPES as readonly string[]).includes(value)) {
    return value as EmploymentType;
  }
  return '';
}

function parsePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

export function JobsListPage() {
  const { user } = useAuth();
  const routeLocation = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentListUrl = `${routeLocation.pathname}${routeLocation.search}`;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(LAST_JOBS_LIST_URL_KEY, currentListUrl);
    } catch {
      // Ignore storage unavailability in restricted environments.
    }
  }, [currentListUrl]);

  const activeQ = searchParams.get('q') ?? '';
  const activeLocation = searchParams.get('location') ?? '';
  const activeWorkMode = parseWorkMode(searchParams.get('work_mode'));
  const activeEmploymentType = parseEmploymentType(searchParams.get('employment_type'));
  const activePage = parsePage(searchParams.get('page'));

  const [qInput, setQInput] = useState(activeQ);
  const [locationInput, setLocationInput] = useState(activeLocation);
  const [workModeInput, setWorkModeInput] = useState<WorkMode | ''>(activeWorkMode);
  const [employmentTypeInput, setEmploymentTypeInput] = useState<EmploymentType | ''>(
    activeEmploymentType,
  );

  const [results, setResults] = useState<JobListResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setQInput(activeQ);
    setLocationInput(activeLocation);
    setWorkModeInput(activeWorkMode);
    setEmploymentTypeInput(activeEmploymentType);
  }, [activeQ, activeLocation, activeWorkMode, activeEmploymentType]);

  const loadJobs = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await searchPublicJobs(
          {
            q: activeQ,
            location: activeLocation,
            work_mode: activeWorkMode,
            employment_type: activeEmploymentType,
            page: activePage,
            page_size: DEFAULT_PAGE_SIZE,
          },
          signal,
        );
        setResults(data);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setResults(null);
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Unable to load job postings right now. Please try again.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [activeQ, activeLocation, activeWorkMode, activeEmploymentType, activePage],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadJobs(controller.signal);
    return () => controller.abort();
  }, [loadJobs]);

  const hasActiveFilters = Boolean(
    activeQ.trim() || activeLocation.trim() || activeWorkMode || activeEmploymentType,
  );

  function applyFilters(next: {
    q: string;
    location: string;
    workMode: WorkMode | '';
    employmentType: EmploymentType | '';
    page: number;
  }) {
    const params = new URLSearchParams();
    if (next.q.trim()) {
      params.set('q', next.q.trim());
    }
    if (next.location.trim()) {
      params.set('location', next.location.trim());
    }
    if (next.workMode) {
      params.set('work_mode', next.workMode);
    }
    if (next.employmentType) {
      params.set('employment_type', next.employmentType);
    }
    if (next.page > 1) {
      params.set('page', String(next.page));
    }
    setSearchParams(params);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyFilters({
      q: qInput,
      location: locationInput,
      workMode: workModeInput,
      employmentType: employmentTypeInput,
      page: 1,
    });
  }

  function handleClearFilters() {
    setQInput('');
    setLocationInput('');
    setWorkModeInput('');
    setEmploymentTypeInput('');
    setSearchParams(new URLSearchParams());
  }

  function handlePageChange(nextPage: number) {
    applyFilters({
      q: activeQ,
      location: activeLocation,
      workMode: activeWorkMode,
      employmentType: activeEmploymentType,
      page: nextPage,
    });
  }

  const rangeStart = results && results.total > 0 ? (results.page - 1) * results.page_size + 1 : 0;
  const rangeEnd = results ? Math.min(results.page * results.page_size, results.total) : 0;

  return (
    <div className="page-stack">
      <section className="hero hero--row" aria-labelledby="jobs-heading">
        <div>
          <h1 id="jobs-heading" className="hero__title">
            Find Your Next Role
          </h1>
          <p className="hero__subtitle">
            Browse published opportunities from employers. Filter by role, company, location, work
            mode, or employment type.
          </p>
        </div>

        {user?.role === 'Employer' ? (
          <div>
            <Link to="/employer/jobs/new" className="btn btn--primary">
              Post a Job
            </Link>
          </div>
        ) : null}
      </section>

      <Card>
        <form
          role="search"
          aria-label="Search published jobs"
          onSubmit={handleSearchSubmit}
          className="filter-form"
        >
          <div className="filter-grid">
            <div className="form-field">
              <label htmlFor="search-q" className="form-label">
                Job title or company
              </label>
              <input
                id="search-q"
                name="q"
                type="search"
                className="form-input"
                placeholder="e.g. Backend Engineer or Acme"
                value={qInput}
                onChange={(event) => setQInput(event.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="search-location" className="form-label">
                Location
              </label>
              <input
                id="search-location"
                name="location"
                type="text"
                className="form-input"
                placeholder="e.g. Milan, Remote"
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="search-work-mode" className="form-label">
                Work mode
              </label>
              <select
                id="search-work-mode"
                name="work_mode"
                className="form-input"
                value={workModeInput}
                onChange={(event) => setWorkModeInput(event.target.value as WorkMode | '')}
              >
                <option value="">All work modes</option>
                {WORK_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="search-employment-type" className="form-label">
                Employment type
              </label>
              <select
                id="search-employment-type"
                name="employment_type"
                className="form-input"
                value={employmentTypeInput}
                onChange={(event) =>
                  setEmploymentTypeInput(event.target.value as EmploymentType | '')
                }
              >
                <option value="">All employment types</option>
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="filter-actions">
            <Button type="submit">Search jobs</Button>
            {hasActiveFilters ? (
              <Button variant="secondary" onClick={handleClearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      {isLoading ? (
        <Card>
          <Spinner label="Loading published jobs…" />
        </Card>
      ) : null}

      {!isLoading && errorMessage ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Could not load job listings">
              {errorMessage}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadJobs()}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && !errorMessage && results ? (
        <section aria-label="Job search results" className="page-stack">
          <div className="results-bar">
            <p className="results-bar__count" role="status" aria-live="polite">
              {results.total === 0
                ? '0 published jobs found'
                : `Showing ${rangeStart}–${rangeEnd} of ${results.total} published ${
                    results.total === 1 ? 'job' : 'jobs'
                  }`}
            </p>
            <span className="results-bar__sort">Sorted newest first</span>
          </div>

          {results.items.length === 0 ? (
            <Card>
              <div className="empty-state">
                <h2 className="section-title">
                  {hasActiveFilters ? 'No matching jobs found' : 'No published jobs yet'}
                </h2>
                <p className="empty-state__desc">
                  {hasActiveFilters
                    ? 'Try adjusting or clearing your search keywords and filters.'
                    : 'Check back soon or sign in as an Employer to publish the first opportunity.'}
                </p>
                {hasActiveFilters ? (
                  <Button variant="secondary" onClick={handleClearFilters}>
                    Clear filters
                  </Button>
                ) : null}
              </div>
            </Card>
          ) : (
            <div className="job-list">
              {results.items.map((job) => (
                <JobCard key={job.id} job={job} returnTo={currentListUrl} />
              ))}
            </div>
          )}

          <Pagination
            page={results.page}
            pageSize={results.page_size}
            total={results.total}
            onPageChange={handlePageChange}
          />
        </section>
      ) : null}
    </div>
  );
}
