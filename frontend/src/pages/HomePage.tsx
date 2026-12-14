import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { searchPublicJobs } from "../api/jobs";
import { FormattedTime } from "../components/FormattedTime";
import { HealthStatusCard } from "../components/HealthStatusCard";
import { JobMetaChips } from "../components/JobMetaChips";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../hooks/useAuth";
import { useHealthStatus } from "../hooks/useHealthStatus";
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type JobListResponse,
  type WorkMode,
} from "../types/job";
import styles from "./HomePage.module.css";

const DEFAULT_PAGE_SIZE = 10;
export const LAST_JOB_SEARCH_STORAGE_KEY = "jobboard_last_job_search";

function parseWorkMode(raw: string | null): WorkMode | "" {
  if (raw && (WORK_MODES as readonly string[]).includes(raw)) {
    return raw as WorkMode;
  }
  return "";
}

function parseEmploymentType(raw: string | null): EmploymentType | "" {
  if (raw && (EMPLOYMENT_TYPES as readonly string[]).includes(raw)) {
    return raw as EmploymentType;
  }
  return "";
}

function parsePage(raw: string | null): number {
  if (!raw) {
    return 1;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function buildExcerpt(description: string, maxLength = 190): string {
  const normalized = description.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

export function HomePage() {
  const { phase, isRefreshing, data, errorMessage, lastCheckedAt, refresh } =
    useHealthStatus();
  const { status: authStatus, user } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeQuery = searchParams.get("q") ?? "";
  const activeLocation = searchParams.get("location") ?? "";
  const activeWorkMode = parseWorkMode(searchParams.get("work_mode"));
  const activeEmploymentType = parseEmploymentType(searchParams.get("employment_type"));
  const activePage = parsePage(searchParams.get("page"));

  const [draftQuery, setDraftQuery] = useState(activeQuery);
  const [draftLocation, setDraftLocation] = useState(activeLocation);
  const [draftWorkMode, setDraftWorkMode] = useState<WorkMode | "">(activeWorkMode);
  const [draftEmploymentType, setDraftEmploymentType] = useState<EmploymentType | "">(
    activeEmploymentType,
  );

  const [jobsData, setJobsData] = useState<JobListResponse | null>(null);
  const [isLoadingJobs, setIsLoadingJobs] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    try {
      if (location.search) {
        window.sessionStorage.setItem(LAST_JOB_SEARCH_STORAGE_KEY, location.search);
      } else {
        window.sessionStorage.removeItem(LAST_JOB_SEARCH_STORAGE_KEY);
      }
    } catch {
      // Ignore storage restrictions in private browsing environments
    }
  }, [location.search]);

  useEffect(() => {
    setDraftQuery(activeQuery);
    setDraftLocation(activeLocation);
    setDraftWorkMode(activeWorkMode);
    setDraftEmploymentType(activeEmploymentType);
  }, [activeQuery, activeLocation, activeWorkMode, activeEmploymentType]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingJobs(true);
    setJobsError(null);

    searchPublicJobs(
      {
        q: activeQuery,
        location: activeLocation,
        work_mode: activeWorkMode,
        employment_type: activeEmploymentType,
        page: activePage,
        page_size: DEFAULT_PAGE_SIZE,
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setJobsData(result);
        setIsLoadingJobs(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof ApiClientError
            ? error.message
            : "Unable to load published jobs right now.";
        setJobsError(message);
        setIsLoadingJobs(false);
      });

    return () => {
      controller.abort();
    };
  }, [
    activeQuery,
    activeLocation,
    activeWorkMode,
    activeEmploymentType,
    activePage,
    reloadNonce,
  ]);

  const applySearchParams = useCallback(
    (next: {
      q: string;
      location: string;
      workMode: WorkMode | "";
      employmentType: EmploymentType | "";
      page: number;
    }) => {
      const params = new URLSearchParams();
      if (next.q.trim()) {
        params.set("q", next.q.trim());
      }
      if (next.location.trim()) {
        params.set("location", next.location.trim());
      }
      if (next.workMode) {
        params.set("work_mode", next.workMode);
      }
      if (next.employmentType) {
        params.set("employment_type", next.employmentType);
      }
      if (next.page > 1) {
        params.set("page", String(next.page));
      }
      setSearchParams(params);
    },
    [setSearchParams],
  );

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    applySearchParams({
      q: draftQuery,
      location: draftLocation,
      workMode: draftWorkMode,
      employmentType: draftEmploymentType,
      page: 1,
    });
  };

  const handleWorkModeChange = (value: WorkMode | "") => {
    setDraftWorkMode(value);
    applySearchParams({
      q: draftQuery,
      location: draftLocation,
      workMode: value,
      employmentType: draftEmploymentType,
      page: 1,
    });
  };

  const handleEmploymentTypeChange = (value: EmploymentType | "") => {
    setDraftEmploymentType(value);
    applySearchParams({
      q: draftQuery,
      location: draftLocation,
      workMode: draftWorkMode,
      employmentType: value,
      page: 1,
    });
  };

  const handleClearFilters = () => {
    setDraftQuery("");
    setDraftLocation("");
    setDraftWorkMode("");
    setDraftEmploymentType("");
    setSearchParams(new URLSearchParams());
  };

  const handlePageChange = (nextPage: number) => {
    applySearchParams({
      q: activeQuery,
      location: activeLocation,
      workMode: activeWorkMode,
      employmentType: activeEmploymentType,
      page: nextPage,
    });
  };

  const hasActiveFilters = Boolean(
    activeQuery || activeLocation || activeWorkMode || activeEmploymentType,
  );
  const totalJobs = jobsData?.total ?? 0;

  return (
    <div className={styles.page}>
      <section className={styles.intro} aria-labelledby="platform-title">
        <p className={styles.eyebrow}>Recruitment Platform</p>
        <h1 id="platform-title" className={styles.title}>
          JobBoard Recruitment Platform
        </h1>
        <p className={styles.lead}>
          Search open opportunities by title, company, location, work mode, or employment type.
        </p>

        <div className={styles.ctaRow}>
          {authStatus === "authenticated" && user !== null ? (
            <>
              {user.role === "Employer" ? (
                <>
                  <Link className={styles.primaryLink} to="/employer/jobs/new">
                    Post a job
                  </Link>
                  <Link className={styles.secondaryLink} to="/employer/jobs">
                    Manage my jobs
                  </Link>
                </>
              ) : (
                <>
                  <Link className={styles.primaryLink} to="/applications">
                    My applications
                  </Link>
                  <Link className={styles.secondaryLink} to="/account">
                    Account
                  </Link>
                </>
              )}
              <span className={styles.signedInNote}>
                Signed in as <strong>{user.email}</strong> ({user.role})
              </span>
            </>
          ) : (
            <>
              <Link className={styles.primaryLink} to="/register">
                Create account
              </Link>
              <Link className={styles.secondaryLink} to="/login">
                Log in
              </Link>
            </>
          )}
        </div>
      </section>

      <section className={styles.searchSection} aria-labelledby="browse-jobs-heading">
        <div className={styles.searchCard}>
          <h2 id="browse-jobs-heading" className={styles.sectionHeading}>
            Browse Published Jobs
          </h2>

          <form
            className={styles.searchForm}
            role="search"
            aria-label="Job search"
            onSubmit={handleSearchSubmit}
          >
            <div className={styles.filterGrid}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="job-search-q">
                  Title or company
                </label>
                <input
                  id="job-search-q"
                  name="q"
                  type="search"
                  className={styles.input}
                  placeholder="e.g. Backend Engineer or Acme"
                  value={draftQuery}
                  onChange={(event) => setDraftQuery(event.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="job-search-location">
                  Location
                </label>
                <input
                  id="job-search-location"
                  name="location"
                  type="text"
                  className={styles.input}
                  placeholder="e.g. Berlin or Remote"
                  value={draftLocation}
                  onChange={(event) => setDraftLocation(event.target.value)}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="job-search-work-mode">
                  Work mode
                </label>
                <select
                  id="job-search-work-mode"
                  name="work_mode"
                  className={styles.select}
                  value={draftWorkMode}
                  onChange={(event) => handleWorkModeChange(event.target.value as WorkMode | "")}
                >
                  <option value="">All work modes</option>
                  {WORK_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="job-search-employment-type">
                  Employment type
                </label>
                <select
                  id="job-search-employment-type"
                  name="employment_type"
                  className={styles.select}
                  value={draftEmploymentType}
                  onChange={(event) =>
                    handleEmploymentTypeChange(event.target.value as EmploymentType | "")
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

            <div className={styles.searchActions}>
              <button type="submit" className={styles.searchButton}>
                Search
              </button>
              <button
                type="button"
                className={styles.clearButton}
                onClick={handleClearFilters}
                disabled={
                  !hasActiveFilters &&
                  !draftQuery &&
                  !draftLocation &&
                  !draftWorkMode &&
                  !draftEmploymentType
                }
              >
                Clear filters
              </button>
            </div>
          </form>
        </div>

        <div className={styles.resultsHeader}>
          <h3 className={styles.resultsHeading}>Open Positions</h3>
          {!isLoadingJobs && !jobsError && (
            <p className={styles.resultsCount}>
              {totalJobs === 1 ? "1 published job" : `${totalJobs} published jobs`}
            </p>
          )}
        </div>

        {isLoadingJobs && (
          <div className={styles.stateCard} role="status" aria-live="polite" aria-busy="true">
            <p>Loading published jobs...</p>
          </div>
        )}

        {!isLoadingJobs && jobsError && (
          <div className={`${styles.stateCard} ${styles.errorCard}`} role="alert">
            <p>{jobsError}</p>
            <button
              type="button"
              className={styles.clearButton}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              Retry search
            </button>
          </div>
        )}

        {!isLoadingJobs && !jobsError && jobsData && jobsData.items.length === 0 && (
          <div className={styles.stateCard} role="status">
            <p>
              {hasActiveFilters
                ? "No published jobs match your current search or filter criteria."
                : "No job postings are published right now."}
            </p>
            {hasActiveFilters && (
              <button type="button" className={styles.clearButton} onClick={handleClearFilters}>
                Reset search
              </button>
            )}
          </div>
        )}

        {!isLoadingJobs && !jobsError && jobsData && jobsData.items.length > 0 && (
          <>
            <ul className={styles.jobList}>
              {jobsData.items.map((job) => (
                <li key={job.id} className={styles.jobCard}>
                  <div className={styles.jobCardHeader}>
                    <div className={styles.jobTitleGroup}>
                      <h4 className={styles.jobTitle}>
                        <Link
                          className={styles.jobTitleLink}
                          to={`/jobs/${job.id}`}
                          state={{ fromSearch: location.search }}
                        >
                          {job.title}
                        </Link>
                      </h4>
                      <p className={styles.companyName}>{job.company_name}</p>
                    </div>
                    <span className={styles.postedDate}>
                      Posted <FormattedTime isoString={job.created_at} format="date" />
                    </span>
                  </div>

                  <JobMetaChips
                    location={job.location}
                    workMode={job.work_mode}
                    employmentType={job.employment_type}
                  />

                  <p className={styles.excerpt}>{buildExcerpt(job.description)}</p>

                  <div className={styles.jobFooter}>
                    <Link
                      className={styles.detailsLink}
                      to={`/jobs/${job.id}`}
                      state={{ fromSearch: location.search }}
                    >
                      View details
                    </Link>
                  </div>
                </li>
              ))}
            </ul>

            <PaginationControls
              page={jobsData.page}
              pageSize={jobsData.page_size}
              total={jobsData.total}
              ariaLabel="Job search pagination"
              onPageChange={handlePageChange}
            />
          </>
        )}
      </section>

      <HealthStatusCard
        state={{ phase, isRefreshing, data, errorMessage, lastCheckedAt }}
        onRefresh={refresh}
      />
    </div>
  );
}
