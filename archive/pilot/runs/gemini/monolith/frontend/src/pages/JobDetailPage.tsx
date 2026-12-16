import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { fetchJobDetails } from "../api/jobs";
import { ApplicationForm } from "../components/ApplicationForm";
import { BackLink } from "../components/BackLink";
import { FormattedTime } from "../components/FormattedTime";
import { JobMetaChips } from "../components/JobMetaChips";
import { JobStatusBadge } from "../components/JobStatusBadge";
import { StatePanel } from "../components/StatePanel";
import { StatusBanner } from "../components/StatusBanner";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import type { Job } from "../types/job";
import { LAST_JOB_SEARCH_STORAGE_KEY } from "../utils/storageKeys";
import styles from "./JobDetailPage.module.css";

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

  useDocumentTitle(job ? `${job.title} at ${job.company_name}` : "Job Details");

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
      <BackLink to={backToResultsPath} label="← Back to job listings" />

      {isLoading && (
        <StatePanel tone="loading">
          <p>Loading job details...</p>
        </StatePanel>
      )}

      {!isLoading && notFound && (
        <StatePanel
          tone="error"
          title="Job posting not found"
          action={
            <Link className={ui.primaryButton} to="/">
              Browse published jobs
            </Link>
          }
        >
          <p>The requested job posting does not exist or could not be found.</p>
        </StatePanel>
      )}

      {!isLoading && !notFound && errorMessage && (
        <StatePanel
          tone="error"
          title="Unable to load job"
          action={
            <button
              type="button"
              className={ui.secondaryButton}
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              Retry
            </button>
          }
        >
          <p>{errorMessage}</p>
        </StatePanel>
      )}

      {!isLoading && !notFound && !errorMessage && job !== null && (
        <article className={`${ui.card} ${styles.card}`} aria-labelledby="job-detail-title">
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
            <StatusBanner tone="warning" role="note">
              This job posting is closed and is no longer listed in public search results.
            </StatusBanner>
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
            <div className={ui.actionsRow}>
              <Link className={ui.primaryButton} to={`/employer/jobs/${job.id}/applicants`}>
                View applicants
              </Link>
              <Link className={ui.secondaryButton} to={`/employer/jobs/${job.id}/edit`}>
                Edit job posting
              </Link>
              <Link className={ui.secondaryButton} to="/employer/jobs">
                Manage my jobs
              </Link>
            </div>
          )}

          {job.status === "Published" && user !== null && user.role === "Candidate" && (
            <ApplicationForm jobId={job.id} jobTitle={job.title} />
          )}

          {job.status === "Published" && authStatus === "unauthenticated" && (
            <section className={styles.guestCtaCard} aria-labelledby="guest-apply-heading">
              <h2 id="guest-apply-heading" className={styles.sectionTitle}>
                Interested in this role?
              </h2>
              <p className={styles.guestLead}>
                Sign in with a Candidate account or register to submit an application.
              </p>
              <div className={ui.actionsRow}>
                <Link
                  className={ui.primaryButton}
                  to="/login"
                  state={{ from: `/jobs/${job.id}`, fromSearch: backSearch }}
                >
                  Log in to apply
                </Link>
                <Link
                  className={ui.secondaryButton}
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
