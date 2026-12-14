import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { fetchJobDetails } from "../api/jobs";
import { ApplicationForm } from "../components/ApplicationForm";
import { FormattedTime } from "../components/FormattedTime";
import { JobMetaChips } from "../components/JobMetaChips";
import { JobStatusBadge } from "../components/JobStatusBadge";
import { useAuth } from "../hooks/useAuth";
import type { Job } from "../types/job";
import styles from "./JobDetailPage.module.css";
import { LAST_JOB_SEARCH_STORAGE_KEY } from "./HomePage";

interface JobDetailLocationState {
  fromSearch?: string;
}

function resolveBackSearch(state: JobDetailLocationState | null): string {
  const fromState = state?.fromSearch;
  if (typeof fromState === "string" && fromState.startsWith("?")) {
    return fromState;
  }
  try {
    const stored = window.sessionStorage.getItem(LAST_JOB_SEARCH_STORAGE_KEY);
    if (stored && stored.startsWith("?")) {
      return stored;
    }
  } catch {
    // Ignore storage errors gracefully
  }
  return "";
}

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { status: authStatus, user, accessToken } = useAuth();
  const locationState = (location.state as JobDetailLocationState | null) ?? null;
  const backSearch = resolveBackSearch(locationState);
  const backToResultsPath = backSearch ? `/${backSearch}` : "/";

  const parsedId = id && /^\d+$/.test(id) ? Number.parseInt(id, 10) : null;

  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(parsedId !== null);
  const [notFound, setNotFound] = useState(parsedId === null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (parsedId === null) {
      setIsLoading(false);
      setNotFound(true);
      setJob(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setNotFound(false);
    setErrorMessage(null);

    fetchJobDetails(parsedId, controller.signal, accessToken)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setJob(result);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiClientError && error.statusCode === 404) {
          setNotFound(true);
        } else if (error instanceof ApiClientError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Unable to load job details right now.");
        }
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [parsedId, reloadNonce, accessToken]);

  return (
    <div className={styles.page}>
      <Link className={styles.backLink} to={backToResultsPath}>
        ← Back to job listings
      </Link>

      {isLoading && (
        <section className={styles.card} role="status" aria-live="polite" aria-busy="true">
          <p>Loading job details...</p>
        </section>
      )}

      {!isLoading && notFound && (
        <section className={styles.card} aria-labelledby="job-not-found">
          <h1 id="job-not-found" className={styles.title}>
            Job posting not found
          </h1>
          <p className={styles.description}>
            The requested job posting does not exist or could not be found.
          </p>
          <div className={styles.actions}>
            <Link className={styles.primaryLink} to="/">
              Browse published jobs
            </Link>
          </div>
        </section>
      )}

      {!isLoading && !notFound && errorMessage && (
        <section className={styles.card} role="alert">
          <h1 className={styles.title}>Unable to load job</h1>
          <p className={styles.errorBanner}>{errorMessage}</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        </section>
      )}

      {!isLoading && !notFound && !errorMessage && job !== null && (
        <article className={styles.card} aria-labelledby="job-detail-title">
          <header className={styles.header}>
            <div className={styles.titleGroup}>
              <h1 id="job-detail-title" className={styles.title}>
                {job.title}
              </h1>
              <p className={styles.company}>{job.company_name}</p>
            </div>
            <JobStatusBadge status={job.status} />
          </header>

          <JobMetaChips
            location={job.location}
            workMode={job.work_mode}
            employmentType={job.employment_type}
          />

          {job.status === "Closed" && (
            <div className={styles.noticeBanner} role="status">
              This job posting is closed and is no longer listed in public search results.
            </div>
          )}

          <div className={styles.dates}>
            <span>
              Published: <FormattedTime isoString={job.created_at} />
            </span>
            <span>
              Updated: <FormattedTime isoString={job.updated_at} />
            </span>
          </div>

          <section className={styles.descriptionSection} aria-labelledby="job-description-heading">
            <h2 id="job-description-heading" className={styles.sectionTitle}>
              Job Description
            </h2>
            <p className={styles.description}>{job.description}</p>
          </section>

          {user !== null && user.role === "Employer" && user.id === job.employer_id && (
            <div className={styles.actions}>
              <Link className={styles.primaryLink} to={`/employer/jobs/${job.id}/applicants`}>
                View applicants
              </Link>
              <Link className={styles.secondaryButton} to={`/employer/jobs/${job.id}/edit`}>
                Edit job posting
              </Link>
              <Link className={styles.secondaryButton} to="/employer/jobs">
                Manage my jobs
              </Link>
            </div>
          )}

          {job.status === "Published" && user !== null && user.role === "Candidate" && (
            <ApplicationForm jobId={job.id} jobTitle={job.title} />
          )}

          {job.status === "Published" && authStatus === "unauthenticated" && (
            <section className={styles.descriptionSection} aria-labelledby="guest-apply-heading">
              <h2 id="guest-apply-heading" className={styles.sectionTitle}>
                Interested in this role?
              </h2>
              <p className={styles.description}>
                Sign in with a Candidate account or register to submit an application.
              </p>
              <div className={styles.actions}>
                <Link
                  className={styles.primaryLink}
                  to="/login"
                  state={{ from: `/jobs/${job.id}`, fromSearch: backSearch }}
                >
                  Log in to apply
                </Link>
                <Link
                  className={styles.secondaryButton}
                  to="/register"
                  state={{ from: `/jobs/${job.id}`, fromSearch: backSearch }}
                >
                  Create account
                </Link>
              </div>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
