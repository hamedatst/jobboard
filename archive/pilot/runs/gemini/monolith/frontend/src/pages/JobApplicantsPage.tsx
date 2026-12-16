import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchJobApplications, updateApplicationStatus } from "../api/applications";
import { ApiClientError } from "../api/client";
import { fetchJobDetails } from "../api/jobs";
import { ApplicationStatusBadge } from "../components/ApplicationStatusBadge";
import { BackLink } from "../components/BackLink";
import { FormattedTime } from "../components/FormattedTime";
import { ExternalLinkIcon } from "../components/Icons";
import { JobStatusBadge } from "../components/JobStatusBadge";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { StatePanel } from "../components/StatePanel";
import { StatusBanner } from "../components/StatusBanner";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type EmployerApplicationListResponse,
} from "../types/application";
import type { Job } from "../types/job";
import { parsePositivePage } from "../utils/navigation";
import styles from "./JobApplicantsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

export function JobApplicantsPage() {
  const { id } = useParams<{ id: string }>();
  const parsedId = id && /^\d+$/.test(id) ? Number.parseInt(id, 10) : null;

  const { accessToken, refreshCurrentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePositivePage(searchParams.get("page"));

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

  useDocumentTitle(job ? `Applicants — ${job.title}` : "Applicant Review");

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
      <BackLink to="/employer/jobs" label="← Back to my jobs" />

      {isLoading && (
        <StatePanel tone="loading">
          <p>Loading job applicants...</p>
        </StatePanel>
      )}

      {!isLoading && notFound && (
        <StatePanel
          tone="error"
          title="Job posting not found"
          action={
            <Link className={ui.secondaryButton} to="/employer/jobs">
              Back to my jobs
            </Link>
          }
        >
          <p>The requested job posting does not exist or could not be found.</p>
        </StatePanel>
      )}

      {!isLoading && forbidden && (
        <StatePanel
          tone="error"
          title="Insufficient permissions"
          action={
            <Link className={ui.secondaryButton} to="/employer/jobs">
              Back to my jobs
            </Link>
          }
        >
          <p>You can only view and review applicants for job postings you own.</p>
        </StatePanel>
      )}

      {!isLoading && !notFound && !forbidden && errorMessage && !applicantsData && (
        <StatePanel
          tone="error"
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

      {!isLoading && !notFound && !forbidden && job !== null && applicantsData !== null && (
        <>
          <PageHeader
            eyebrow="Applicant Review"
            title={`Applicants for ${job.title}`}
            subtitle={`${job.company_name} · ${
              applicantsData.total === 1
                ? "1 applicant"
                : `${applicantsData.total} applicants`
            }`}
            aside={<JobStatusBadge status={job.status} />}
          />

          {job.status === "Closed" && (
            <StatusBanner tone="warning" role="note">
              This job posting is closed. Existing applications remain retained for review and status
              updates.
            </StatusBanner>
          )}

          {noticeMessage && (
            <StatusBanner tone="success" role="status">
              {noticeMessage}
            </StatusBanner>
          )}

          {errorMessage && <StatusBanner tone="error">{errorMessage}</StatusBanner>}

          {applicantsData.items.length === 0 ? (
            <StatePanel
              tone="empty"
              action={
                page > 1 && applicantsData.total > 0 ? (
                  <button
                    type="button"
                    className={ui.primaryButton}
                    onClick={() => handlePageChange(1)}
                  >
                    Go to first page
                  </button>
                ) : undefined
              }
            >
              <p>
                {page > 1 && applicantsData.total > 0
                  ? "No applicants on this page."
                  : "No candidates have applied to this job posting yet."}
              </p>
            </StatePanel>
          ) : (
            <>
              <ul className={styles.list}>
                {applicantsData.items.map((item) => {
                  const selectedStatus = draftStatuses[item.id] ?? item.status;
                  const isRowUpdating = updatingId === item.id;
                  return (
                    <li key={item.id} className={`${ui.card} ${styles.card}`}>
                      <div className={styles.cardHeader}>
                        <div className={styles.applicantGroup}>
                          <h2 className={styles.applicantEmail}>{item.candidate_email}</h2>
                          <span className={styles.submittedAt}>
                            Submitted <FormattedTime isoString={item.created_at} />
                          </span>
                        </div>
                        <ApplicationStatusBadge status={item.status} />
                      </div>

                      <div className={styles.coverLetterSection}>
                        <p className={ui.sectionLabel}>Cover letter</p>
                        <p className={styles.coverLetter}>{item.cover_letter}</p>
                      </div>

                      {item.resume_url && (
                        <a
                          className={ui.externalLink}
                          href={item.resume_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>Open résumé link</span>
                          <ExternalLinkIcon />
                        </a>
                      )}

                      <div className={styles.statusControls}>
                        <label className={styles.statusLabel} htmlFor={`app-status-${item.id}`}>
                          Status
                        </label>
                        <select
                          id={`app-status-${item.id}`}
                          className={`${ui.select} ${styles.statusSelect}`}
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
                          className={ui.primaryButton}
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
