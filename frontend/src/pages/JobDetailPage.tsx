import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { fetchJobById } from "../api/jobs";
import { ApplicationForm } from "../components/applications/ApplicationForm";
import { Alert } from "../components/ui/Alert";
import { LinkButton } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { LoadingState } from "../components/ui/LoadingState";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { Job } from "../types/jobs";
import type { AuthFlowNavigationState } from "../types/navigation";
import { formatDate, getJobStatusTone } from "../utils/format";
import styles from "./JobDetailPage.module.css";

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { user, token } = useAuth();
  const locationState = (location.state as AuthFlowNavigationState | null) ?? null;
  const backToResults =
    locationState?.fromSearch && locationState.fromSearch.startsWith("/")
      ? locationState.fromSearch
      : "/";

  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  usePageTitle(job ? job.title : "Job details");

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setNotFound(false);
    setErrorMessage(null);

    void fetchJobById(id, controller.signal, token)
      .then((fetched) => {
        if (!controller.signal.aborted) {
          setJob(fetched);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
          setNotFound(true);
          return;
        }
        setErrorMessage(
          error instanceof ApiError ? error.message : "Unable to load this job posting.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [id, token]);

  const isOwner = Boolean(job && user && user.role === "Employer" && user.id === job.employer_id);

  return (
    <div className={styles.page}>
      <Link to={backToResults} className={styles.backLink}>
        &larr; Back to job listings
      </Link>

      {isLoading && (
        <LoadingState
          title="Loading job details"
          message="Retrieving the complete job description."
        />
      )}

      {!isLoading && notFound && (
        <Card as="section" ariaLabelledBy="job-not-found-heading">
          <h1 id="job-not-found-heading" className={styles.title}>
            Job posting not found
          </h1>
          <Alert
            tone="danger"
            title="Posting unavailable"
            message="The requested job posting does not exist."
            role="alert"
          />
        </Card>
      )}

      {!isLoading && errorMessage && (
        <Alert tone="danger" title="Error loading job" message={errorMessage} role="alert" />
      )}

      {!isLoading && job && (
        <Card as="article" ariaLabelledBy="job-detail-heading">
          <div className={styles.headerRow}>
            <div className={styles.titleBlock}>
              <h1 id="job-detail-heading" className={styles.title}>
                {job.title}
              </h1>
              <p className={styles.company}>{job.company_name}</p>
            </div>
            <StatusBadge tone={getJobStatusTone(job.status)} label={job.status} />
          </div>

          {job.status === "Closed" && (
            <div className={styles.closedBanner}>
              <Alert
                tone="info"
                title="This job posting is closed"
                message="Closed jobs are no longer listed in public search results."
                role="status"
              />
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
              <dt className={styles.metaLabel}>Published</dt>
              <dd className={styles.metaValue}>
                <time dateTime={job.created_at}>{formatDate(job.created_at)}</time>
              </dd>
            </div>
          </dl>

          <section aria-labelledby="job-description-heading">
            <h2 id="job-description-heading" className={styles.sectionHeading}>
              Job description
            </h2>
            <p className={styles.description}>{job.description}</p>
          </section>

          {isOwner && (
            <div className={styles.ownerActions}>
              <LinkButton to={`/employer/jobs/${job.id}/applicants`}>View applicants</LinkButton>
              <LinkButton to={`/employer/jobs/${job.id}/edit`} variant="secondary">
                Edit job posting
              </LinkButton>
              <Link to="/employer/jobs">Manage all my jobs</Link>
            </div>
          )}
        </Card>
      )}

      {!isLoading && job && job.status === "Published" && user?.role === "Candidate" && token && (
        <Card as="section" ariaLabelledBy="apply-section-heading">
          <h2 id="apply-section-heading" className={styles.sectionHeading}>
            Apply for this role
          </h2>
          <ApplicationForm jobId={job.id} jobTitle={job.title} token={token} />
        </Card>
      )}

      {!isLoading && job && job.status === "Published" && !user && (
        <Card as="section" ariaLabelledBy="guest-apply-heading">
          <h2 id="guest-apply-heading" className={styles.sectionHeading}>
            Interested in this role?
          </h2>
          <p className={styles.guestPrompt}>
            Log in or register a Candidate account to submit your application.
          </p>
          <div className={styles.guestActions}>
            <LinkButton
              to="/login"
              state={{ from: `/jobs/${job.id}`, fromSearch: backToResults }}
            >
              Log in to apply
            </LinkButton>
            <Link
              to="/register"
              state={{ from: `/jobs/${job.id}`, fromSearch: backToResults }}
            >
              Create a Candidate account
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
