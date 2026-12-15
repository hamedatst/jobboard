import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { extractApiErrorMessage } from "../api/client";
import { fetchPublicJobs } from "../api/jobs";
import { JobCard } from "../components/jobs/JobCard";
import { JobFilters, type JobFilterValues } from "../components/jobs/JobFilters";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Pagination } from "../components/ui/Pagination";
import { Spinner } from "../components/ui/Spinner";
import { useAuth } from "../hooks/useAuth";
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type Job,
  type WorkMode,
} from "../types/job";
import { saveLastJobsSearchUrl } from "../utils/navigationState";
import styles from "./JobsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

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

function parsePageNumber(raw: string | null): number {
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 1) {
    return parsed;
  }
  return 1;
}

export function JobsPage() {
  const { status: authStatus, user } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentSearchUrl = `${location.pathname}${location.search}`;

  useEffect(() => {
    saveLastJobsSearchUrl(currentSearchUrl);
  }, [currentSearchUrl]);

  const filterValues = useMemo<JobFilterValues>(
    () => ({
      q: searchParams.get("q") ?? "",
      location: searchParams.get("location") ?? "",
      work_mode: parseWorkMode(searchParams.get("work_mode")),
      employment_type: parseEmploymentType(searchParams.get("employment_type")),
    }),
    [searchParams]
  );

  const page = parsePageNumber(searchParams.get("page"));

  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const hasActiveFilters = Boolean(
    filterValues.q ||
      filterValues.location ||
      filterValues.work_mode ||
      filterValues.employment_type
  );

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadJobs() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await fetchPublicJobs(
          {
            q: filterValues.q || undefined,
            location: filterValues.location || undefined,
            work_mode: filterValues.work_mode || undefined,
            employment_type: filterValues.employment_type || undefined,
            page,
            page_size: DEFAULT_PAGE_SIZE,
          },
          controller.signal
        );
        if (!isActive || controller.signal.aborted) {
          return;
        }
        setJobs(result.items);
        setTotal(result.total);
      } catch (error: unknown) {
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setErrorMessage(
          extractApiErrorMessage(
            error,
            "Unable to load published job listings right now. Please try again."
          )
        );
      } finally {
        if (isActive && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadJobs();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [filterValues, page, reloadNonce]);

  const updateUrlParams = useCallback(
    (nextFilters: JobFilterValues, nextPage: number) => {
      const next = new URLSearchParams();
      if (nextFilters.q) next.set("q", nextFilters.q);
      if (nextFilters.location) next.set("location", nextFilters.location);
      if (nextFilters.work_mode) next.set("work_mode", nextFilters.work_mode);
      if (nextFilters.employment_type) next.set("employment_type", nextFilters.employment_type);
      if (nextPage > 1) next.set("page", String(nextPage));
      setSearchParams(next);
    },
    [setSearchParams]
  );

  function handleApplyFilters(nextFilters: JobFilterValues) {
    updateUrlParams(nextFilters, 1);
  }

  function handleResetFilters() {
    setSearchParams(new URLSearchParams());
  }

  function handlePageChange(nextPage: number) {
    updateUrlParams(filterValues, nextPage);
  }

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="jobs-hero-heading">
        <h1 id="jobs-hero-heading" className={styles.title}>
          Browse Published Jobs
        </h1>
        <p className={styles.lead}>
          Search open roles by title or company name and filter by location, work mode, and
          employment type.
        </p>

        <div className={styles.heroActions}>
          {authStatus === "authenticated" && user?.role === "Employer" && (
            <>
              <Link to="/employer/jobs/new" className={styles.primaryLink}>
                Post a new job
              </Link>
              <Link to="/employer/jobs" className={styles.secondaryLink}>
                Manage my jobs
              </Link>
            </>
          )}
          {authStatus === "unauthenticated" && (
            <>
              <Link to="/register" className={styles.primaryLink}>
                Create an account
              </Link>
              <Link to="/login" className={styles.secondaryLink}>
                Log in
              </Link>
            </>
          )}
        </div>
      </section>

      <JobFilters
        values={filterValues}
        onApply={handleApplyFilters}
        onReset={handleResetFilters}
        disabled={isLoading}
      />

      {errorMessage && (
        <Alert variant="error" title="Could not load jobs">
          <p>{errorMessage}</p>
          <div className={styles.heroActions}>
            <Button variant="secondary" onClick={() => setReloadNonce((n) => n + 1)}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {isLoading && (
        <Card aria-busy="true">
          <div className={styles.loadingBox}>
            <Spinner label="Loading published jobs" />
            <span>Loading published jobs…</span>
          </div>
        </Card>
      )}

      {!isLoading && !errorMessage && jobs.length === 0 && (
        <Card>
          <div className={styles.emptyState}>
            <h2 className={styles.emptyTitle}>
              {hasActiveFilters ? "No matching jobs found" : "No published jobs yet"}
            </h2>
            <p className={styles.emptyBody}>
              {hasActiveFilters
                ? "Try broadening your keyword, location, work mode, or employment type filters."
                : "New opportunities will appear here as soon as employers publish them."}
            </p>
            {hasActiveFilters && (
              <Button variant="secondary" onClick={handleResetFilters}>
                Clear filters
              </Button>
            )}
          </div>
        </Card>
      )}

      {!isLoading && !errorMessage && jobs.length > 0 && (
        <>
          <div className={styles.resultsHeader}>
            <p className={styles.resultsCount}>
              {total === 1 ? "1 published job" : `${total} published jobs`}
            </p>
            <span className={styles.sortLabel}>Sorted by newest first</span>
          </div>

          <section aria-label="Published job results" className={styles.list}>
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} backTo={currentSearchUrl} />
            ))}
          </section>

          <Pagination
            page={page}
            pageSize={DEFAULT_PAGE_SIZE}
            total={total}
            onPageChange={handlePageChange}
            disabled={isLoading}
          />
        </>
      )}
    </div>
  );
}
