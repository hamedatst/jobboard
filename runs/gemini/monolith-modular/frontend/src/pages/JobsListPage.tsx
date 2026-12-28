import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { searchPublicJobs } from "../api/jobs";
import { JobCard } from "../components/jobs/JobCard";
import { ServiceStatusBar } from "../components/system/ServiceStatusBar";
import { Alert } from "../components/ui/Alert";
import { Button, LinkButton } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { LoadingState } from "../components/ui/LoadingState";
import { Pagination } from "../components/ui/Pagination";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type Job,
  type PaginatedResponse,
  type WorkMode,
} from "../types/jobs";
import { parsePageParam } from "../utils/format";
import styles from "./JobsListPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

function parseWorkMode(value: string | null): WorkMode | "" {
  if (value && (WORK_MODES as readonly string[]).includes(value)) {
    return value as WorkMode;
  }
  return "";
}

function parseEmploymentType(value: string | null): EmploymentType | "" {
  if (value && (EMPLOYMENT_TYPES as readonly string[]).includes(value)) {
    return value as EmploymentType;
  }
  return "";
}

export function JobsListPage() {
  usePageTitle("Jobs");
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentSearchUrl = location.search ? `/${location.search}` : "/";

  const activeQuery = searchParams.get("q") ?? "";
  const activeLocation = searchParams.get("location") ?? "";
  const activeWorkMode = parseWorkMode(searchParams.get("work_mode"));
  const activeEmploymentType = parseEmploymentType(searchParams.get("employment_type"));
  const activePage = parsePageParam(searchParams.get("page"));

  const [queryInput, setQueryInput] = useState(activeQuery);
  const [locationInput, setLocationInput] = useState(activeLocation);
  const [workModeInput, setWorkModeInput] = useState<WorkMode | "">(activeWorkMode);
  const [employmentTypeInput, setEmploymentTypeInput] = useState<EmploymentType | "">(
    activeEmploymentType,
  );

  const [data, setData] = useState<PaginatedResponse<Job> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [requestNonce, setRequestNonce] = useState(0);

  useEffect(() => {
    setQueryInput(activeQuery);
    setLocationInput(activeLocation);
    setWorkModeInput(activeWorkMode);
    setEmploymentTypeInput(activeEmploymentType);
  }, [activeEmploymentType, activeLocation, activeQuery, activeWorkMode]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    void searchPublicJobs(
      {
        q: activeQuery || undefined,
        location: activeLocation || undefined,
        work_mode: activeWorkMode || undefined,
        employment_type: activeEmploymentType || undefined,
        page: activePage,
        page_size: DEFAULT_PAGE_SIZE,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof ApiError
            ? error.message
            : "Unable to load published job listings. Please try again.";
        setErrorMessage(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [activeEmploymentType, activeLocation, activePage, activeQuery, activeWorkMode, requestNonce]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (queryInput.trim()) {
      next.set("q", queryInput.trim());
    }
    if (locationInput.trim()) {
      next.set("location", locationInput.trim());
    }
    if (workModeInput) {
      next.set("work_mode", workModeInput);
    }
    if (employmentTypeInput) {
      next.set("employment_type", employmentTypeInput);
    }
    if (next.toString() === searchParams.toString()) {
      setRequestNonce((count) => count + 1);
    } else {
      setSearchParams(next);
    }
  }

  function clearFilters() {
    setQueryInput("");
    setLocationInput("");
    setWorkModeInput("");
    setEmploymentTypeInput("");
    if (searchParams.toString() === "") {
      setRequestNonce((count) => count + 1);
    } else {
      setSearchParams(new URLSearchParams());
    }
  }

  function retrySearch() {
    setRequestNonce((count) => count + 1);
  }

  function handlePageChange(nextPage: number) {
    const next = new URLSearchParams(searchParams);
    if (nextPage <= 1) {
      next.delete("page");
    } else {
      next.set("page", String(nextPage));
    }
    setSearchParams(next);
  }

  const hasActiveFilters = Boolean(
    activeQuery || activeLocation || activeWorkMode || activeEmploymentType,
  );

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="jobs-hero-heading">
        <div className={styles.heroText}>
          <span className={styles.eyebrow}>Recruitment Platform</span>
          <h1 id="jobs-hero-heading" className={styles.title}>
            Connect employers and job seekers
          </h1>
          <p className={styles.subtitle}>
            Search published roles by title or company, narrow by location, work mode, and
            employment type, and explore full job descriptions.
          </p>
        </div>

        <div className={styles.heroActions}>
          {isAuthenticated && user?.role === "Employer" ? (
            <>
              <LinkButton to="/employer/jobs/new">Post a job</LinkButton>
              <LinkButton to="/employer/jobs" variant="secondary">
                Manage my jobs
              </LinkButton>
            </>
          ) : isAuthenticated && user ? (
            <>
              <LinkButton to="/me/applications">My applications</LinkButton>
              <LinkButton to="/account" variant="secondary">
                My account
              </LinkButton>
            </>
          ) : (
            <>
              <LinkButton to="/register">Create an account</LinkButton>
              <LinkButton to="/login" variant="secondary">
                Log in
              </LinkButton>
            </>
          )}
        </div>
      </section>

      <Card as="section" ariaLabelledBy="job-search-heading">
        <h2 id="job-search-heading" className="sr-only">
          Search and filter jobs
        </h2>
        <form onSubmit={applyFilters} className={styles.filterForm} role="search">
          <div className={styles.filterGrid}>
            <div className={styles.field}>
              <label htmlFor="search-q" className={styles.label}>
                Title or company
              </label>
              <input
                id="search-q"
                name="q"
                type="search"
                className={styles.input}
                placeholder="e.g. Engineer or Acme"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="search-location" className={styles.label}>
                Location
              </label>
              <input
                id="search-location"
                name="location"
                type="text"
                className={styles.input}
                placeholder="e.g. Berlin"
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="search-work-mode" className={styles.label}>
                Work mode
              </label>
              <select
                id="search-work-mode"
                name="work_mode"
                className={styles.select}
                value={workModeInput}
                onChange={(event) => setWorkModeInput(event.target.value as WorkMode | "")}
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
              <label htmlFor="search-employment-type" className={styles.label}>
                Employment type
              </label>
              <select
                id="search-employment-type"
                name="employment_type"
                className={styles.select}
                value={employmentTypeInput}
                onChange={(event) =>
                  setEmploymentTypeInput(event.target.value as EmploymentType | "")
                }
              >
                <option value="">All types</option>
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.filterActions}>
            <Button type="submit">Search jobs</Button>
            {hasActiveFilters && (
              <Button type="button" variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </div>
        </form>
      </Card>

      <section aria-labelledby="published-jobs-heading">
        <div className={styles.resultsHeader}>
          <h2 id="published-jobs-heading" className={styles.resultsHeading}>
            Published jobs
          </h2>
          {data && !isLoading && (
            <p className={styles.resultsCount} aria-live="polite">
              {data.total === 1 ? "1 job found" : `${data.total} jobs found`}
            </p>
          )}
        </div>

        {isLoading && (
          <LoadingState
            title="Loading job listings"
            message="Fetching the latest published opportunities."
          />
        )}

        {!isLoading && errorMessage && (
          <div className={styles.errorState}>
            <Alert tone="danger" title="Could not load jobs" message={errorMessage} role="alert" />
            <Button variant="secondary" onClick={retrySearch}>
              Retry search
            </Button>
          </div>
        )}

        {!isLoading && !errorMessage && data && data.items.length === 0 && (
          <EmptyState
            headingLevel="h3"
            title={hasActiveFilters ? "No matching jobs found" : "No published jobs available yet"}
            description={
              hasActiveFilters
                ? "Try broadening your search keywords or clearing one or more filters."
                : "New job openings published by employers will appear here."
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Reset search filters
                </Button>
              ) : undefined
            }
          />
        )}

        {!isLoading && !errorMessage && data && data.items.length > 0 && (
          <>
            <div className={styles.jobsList}>
              {data.items.map((job) => (
                <JobCard key={job.id} job={job} fromSearch={currentSearchUrl} />
              ))}
            </div>

            <div className={styles.paginationWrap}>
              <Pagination
                page={data.page}
                pageSize={data.page_size}
                total={data.total}
                onPageChange={handlePageChange}
              />
            </div>
          </>
        )}
      </section>

      <ServiceStatusBar />
    </div>
  );
}
