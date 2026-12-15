import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ApiError, extractApiErrorMessage } from "../api/client";
import { fetchJobById } from "../api/jobs";
import { ApplicationForm } from "../components/applications/ApplicationForm";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { Spinner } from "../components/ui/Spinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import type { Job } from "../types/job";
import { formatDateTime } from "../utils/date";
import { getLastJobsSearchUrl, isSafeInternalPath } from "../utils/navigationState";
import styles from "./JobDetailPage.module.css";

function readBackTo(state: unknown): string {
  if (typeof state === "object" && state !== null) {
    const candidate = (state as { backTo?: unknown }).backTo;
    if (isSafeInternalPath(candidate)) {
      return candidate;
    }
  }
  return getLastJobsSearchUrl();
}

export function JobDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { status: authStatus, user, token } = useAuth();
  const backTo = readBackTo(location.state);

  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    async function loadJob(jobId: string) {
      setIsLoading(true);
      setNotFound(false);
      setErrorMessage(null);
      try {
        const fetched = await fetchJobById(jobId, controller.signal, token);
        if (!isActive || controller.signal.aborted) {
          return;
        }
        setJob(fetched);
      } catch (error: unknown) {
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
          setNotFound(true);
        } else {
          setErrorMessage(
            extractApiErrorMessage(error, "Unable to load this job posting right now.")
          );
        }
      } finally {
        if (isActive && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadJob(id);
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [id, token]);

  if (isLoading) {
    return (
      <div className={styles.page}>
        <Card aria-busy="true">
          <div className={styles.loadingBox}>
            <Spinner label="Loading job details" />
            <span>Loading job details…</span>
          </div>
        </Card>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={styles.page}>
        <Card aria-labelledby="job-not-found-heading">
          <h1 id="job-not-found-heading" className={styles.title}>
            Job posting not found
          </h1>
          <p className={styles.company}>
            This job posting does not exist or may have an invalid identifier.
          </p>
          <div className={styles.errorActions}>
            <Link to="/" className={styles.actionLink}>
              Browse published jobs
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (errorMessage || !job) {
    return (
      <div className={styles.page}>
        <Alert variant="error" title="Could not load job details">
          {errorMessage ?? "An unexpected error occurred."}
        </Alert>
        <Link to={backTo} className={styles.backLink}>
          ← Back to jobs
        </Link>
      </div>
    );
  }

  const isOwner = user?.role === "Employer" && user.id === job.employer_id;

  return (
    <div className={styles.page}>
      <Link to={backTo} className={styles.backLink}>
        ← Back to jobs
      </Link>

      <Card as="article" aria-labelledby="job-detail-heading">
        <div className={styles.headerRow}>
          <div className={styles.titleGroup}>
            <h1 id="job-detail-heading" className={styles.title}>
              {job.title}
            </h1>
            <p className={styles.company}>{job.company_name}</p>
          </div>
          <StatusBadge
            tone={job.status === "Published" ? "success" : "warning"}
            label={job.status}
          />
        </div>

        {job.status === "Closed" && (
          <div className={styles.bannerWrap}>
            <Alert variant="warning" title="This position is closed">
              This job posting has been closed by the employer and is no longer listed in public
              search results or accepting new applications.
            </Alert>
          </div>
        )}

        <dl className={styles.metaGrid}>
          <div className={styles.metaItem}>
            <dt className={styles.metaLabel}>Location</dt>
            <dd className={styles.metaValue}>{job.location}</dd>
          </div>
          <div className={styles.metaItem}>
            <dt className={styles.metaLabel}>Work mode</dt>
            <dd className={styles.metaValue}>{job.work_mode}</dd>
          </div>
          <div className={styles.metaItem}>
            <dt className={styles.metaLabel}>Employment type</dt>
            <dd className={styles.metaValue}>{job.employment_type}</dd>
          </div>
          <div className={styles.metaItem}>
            <dt className={styles.metaLabel}>Posted</dt>
            <dd className={styles.metaValue}>
              <time dateTime={job.created_at}>{formatDateTime(job.created_at)}</time>
            </dd>
          </div>
        </dl>

        <section aria-labelledby="job-description-heading">
          <h2 id="job-description-heading" className={styles.sectionHeading}>
            Role Description
          </h2>
          <p className={styles.description}>{job.description}</p>
        </section>

        {isOwner && (
          <div className={styles.ownerActions}>
            <Link to={`/employer/jobs/${job.id}/applicants`} className={styles.actionLink}>
              View applicants
            </Link>
            <Link to={`/employer/jobs/${job.id}/edit`} className={styles.secondaryActionLink}>
              Edit job posting
            </Link>
          </div>
        )}
      </Card>

      {job.status === "Published" && authStatus === "authenticated" && user?.role === "Candidate" && token && (
        <ApplicationForm jobId={job.id} jobTitle={job.title} token={token} />
      )}

      {job.status === "Published" && authStatus === "unauthenticated" && (
        <Card aria-labelledby="apply-guest-heading">
          <h2 id="apply-guest-heading" className={styles.sectionHeading}>
            Interested in this role?
          </h2>
          <p className={styles.ctaBody}>
            Log in or create a Candidate account to submit your application for {job.title}.
          </p>
          <div className={styles.ctaActions}>
            <Link
              to="/login"
              state={{ from: `/jobs/${job.id}`, backTo }}
              className={styles.actionLink}
            >
              Log in to apply
            </Link>
            <Link
              to="/register"
              state={{ from: `/jobs/${job.id}`, backTo }}
              className={styles.secondaryActionLink}
            >
              Create candidate account
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
