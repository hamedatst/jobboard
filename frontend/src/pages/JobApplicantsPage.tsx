import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchJobApplications, updateApplicationStatus } from "../api/applications";
import { ApiClientError } from "../api/client";
import { fetchJobDetails } from "../api/jobs";
import { ApplicationStatusBadge } from "../components/ApplicationStatusBadge";
import { FormattedTime } from "../components/FormattedTime";
import { JobStatusBadge } from "../components/JobStatusBadge";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../hooks/useAuth";
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type EmployerApplicationListResponse,
} from "../types/application";
import type { Job } from "../types/job";
import styles from "./JobApplicantsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

export function JobApplicantsPage() {
  const { id } = useParams<{ id: string }>();
  const parsedId = id && /^\d+$/.test(id) ? Number.parseInt(id, 10) : null;

  const { accessToken, refreshCurrentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawPage = searchParams.get("page");
  const parsedPage = rawPage ? Number.parseInt(rawPage, 10) : 1;
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const [job, setJob] = useState<Job | null>(null);
  const [applicantsData, setApplicantsData] = useState<EmployerApplicationListResponse | null>(
    null,
  );
  const [draftStatuses, setDraftStatuses] = useState<Record<number, ApplicationStatus>>({});
  const [isLoading, setIsLoading] = useState(parsedId !== null);
  const [notFound, setNotFound] = useState(parsedId === null);
  const [forbidden, setForbidden] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (parsedId === null) {
      setIsLoading(false);
      setNotFound(true);
      return;
    }
    if (!accessToken) {
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setNotFound(false);
    setForbidden(false);
    setErrorMessage(null);

    Promise.all([
      fetchJobDetails(parsedId, controller.signal, accessToken),
      fetchJobApplications(accessToken, parsedId, page, DEFAULT_PAGE_SIZE, controller.signal),
    ])
      .then(([jobRes, applicantsRes]) => {
        if (controller.signal.aborted) {
          return;
        }
        setJob(jobRes);
        setApplicantsData(applicantsRes);
        const initialDrafts: Record<number, ApplicationStatus> = {};
        for (const item of applicantsRes.items) {
          initialDrafts[item.id] = item.status;
        }
        setDraftStatuses(initialDrafts);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiClientError) {
          if (error.statusCode === 401) {
            void refreshCurrentUser();
            return;
          }
          if (error.statusCode === 404) {
            setNotFound(true);
            setIsLoading(false);
            return;
          }
          if (error.statusCode === 403) {
            setForbidden(true);
            setIsLoading(false);
            return;
          }
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Unable to load job applicants right now.");
        }
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [parsedId, accessToken, page, reloadNonce, refreshCurrentUser]);

  const handleStatusUpdate = async (
    applicationId: number,
    candidateEmail: string,
    nextStatus: ApplicationStatus,
  ) => {
    if (!accessToken) {
      return;
    }
    setUpdatingId(applicationId);
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const updated = await updateApplicationStatus(accessToken, applicationId, nextStatus);
      setApplicantsData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === updated.id
                  ? { ...item, status: updated.status, updated_at: updated.updated_at }
                  : item,
              ),
            }
          : prev,
      );
      setDraftStatuses((prev) => ({ ...prev, [applicationId]: updated.status }));
      setNoticeMessage(`Updated application status for ${candidateEmail} to ${updated.status}.`);
    } catch (error) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        await refreshCurrentUser();
        return;
      }
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to update application status right now.";
      setErrorMessage(message);
    } finally {
      setUpdatingId(null);
    }
  };

  const handlePageChange = (nextPage: number) => {
    const params = new URLSearchParams();
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    setSearchParams(params);
  };

  return (
    <div className={styles.page}>
      <Link className={styles.backLink} to="/employer/jobs">
        ← Back to my jobs
      </Link>

      {isLoading && (
        <div className={styles.stateCard} role="status" aria-live="polite" aria-busy="true">
          <p>Loading job applicants...</p>
        </div>
      )}

      {!isLoading && notFound && (
        <section className={styles.stateCard} role="alert">
          <h1 className={styles.title}>Job posting not found</h1>
          <p className={styles.subtitle}>
            The requested job posting does not exist or could not be found.
          </p>
          <Link className={styles.secondaryLink} to="/employer/jobs">
            Back to my jobs
          </Link>
        </section>
      )}

      {!isLoading && forbidden && (
        <section className={styles.stateCard} role="alert">
          <h1 className={styles.title}>Insufficient permissions</h1>
          <p className={styles.subtitle}>
            You can only view and review applicants for job postings you own.
          </p>
          <Link className={styles.secondaryLink} to="/employer/jobs">
            Back to my jobs
          </Link>
        </section>
      )}

      {!isLoading && !notFound && !forbidden && errorMessage && !applicantsData && (
        <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
          <p>{errorMessage}</p>
          <button
            type="button"
            className={styles.secondaryLink}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !notFound && !forbidden && job !== null && applicantsData !== null && (
        <>
          <header className={styles.header}>
            <div>
              <p className={styles.eyebrow}>Applicant Review</p>
              <h1 className={styles.title}>Applicants for {job.title}</h1>
              <p className={styles.subtitle}>
                {job.company_name} ·{" "}
                {applicantsData.total === 1
                  ? "1 applicant"
                  : `${applicantsData.total} applicants`}
              </p>
            </div>
            <JobStatusBadge status={job.status} />
          </header>

          {noticeMessage && (
            <div
              className={`${styles.banner} ${styles.bannerSuccess}`}
              role="status"
              aria-live="polite"
            >
              {noticeMessage}
            </div>
          )}

          {errorMessage && (
            <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
              {errorMessage}
            </div>
          )}

          {applicantsData.items.length === 0 ? (
            <div className={styles.stateCard} role="status">
              <p>No candidates have applied to this job posting yet.</p>
            </div>
          ) : (
            <>
              <ul className={styles.list}>
                {applicantsData.items.map((item) => {
                  const selectedStatus = draftStatuses[item.id] ?? item.status;
                  const isRowUpdating = updatingId === item.id;
                  return (
                    <li key={item.id} className={styles.card}>
                      <div className={styles.cardHeader}>
                        <div className={styles.applicantGroup}>
                          <h2 className={styles.applicantEmail}>{item.candidate_email}</h2>
                          <span className={styles.submittedAt}>
                            Submitted <FormattedTime isoString={item.created_at} />
                          </span>
                        </div>
                        <ApplicationStatusBadge status={item.status} />
                      </div>

                      <div>
                        <p className={styles.coverLetterLabel}>Cover letter</p>
                        <p className={styles.coverLetter}>{item.cover_letter}</p>
                      </div>

                      {item.resume_url && (
                        <a
                          className={styles.resumeLink}
                          href={item.resume_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open résumé link
                        </a>
                      )}

                      <div className={styles.statusControls}>
                        <label className={styles.statusLabel} htmlFor={`app-status-${item.id}`}>
                          Status
                        </label>
                        <select
                          id={`app-status-${item.id}`}
                          className={styles.select}
                          value={selectedStatus}
                          disabled={isRowUpdating}
                          onChange={(event) => {
                            const next = event.target.value as ApplicationStatus;
                            setDraftStatuses((prev) => ({ ...prev, [item.id]: next }));
                            void handleStatusUpdate(item.id, item.candidate_email, next);
                          }}
                        >
                          {APPLICATION_STATUSES.map((statusOption) => (
                            <option key={statusOption} value={statusOption}>
                              {statusOption}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className={styles.saveButton}
                          disabled={isRowUpdating}
                          onClick={() =>
                            handleStatusUpdate(item.id, item.candidate_email, selectedStatus)
                          }
                        >
                          {isRowUpdating ? "Saving..." : "Save status"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <PaginationControls
                page={applicantsData.page}
                pageSize={applicantsData.page_size}
                total={applicantsData.total}
                ariaLabel="Job applicants pagination"
                onPageChange={handlePageChange}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
