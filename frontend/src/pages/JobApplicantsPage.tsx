import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchJobApplicants, updateApplicationStatus } from "../api/applications";
import { ApiError, extractApiErrorMessage } from "../api/client";
import { fetchJobById } from "../api/jobs";
import { ApplicationStatusBadge } from "../components/applications/ApplicationStatusBadge";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Pagination } from "../components/ui/Pagination";
import { SelectField } from "../components/ui/SelectField";
import { Spinner } from "../components/ui/Spinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type EmployerApplicant,
} from "../types/application";
import type { Job } from "../types/job";
import { formatDateTime } from "../utils/date";
import styles from "./JobApplicantsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;
const STATUS_OPTIONS = APPLICATION_STATUSES.map((status) => ({ value: status, label: status }));

function parsePage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function JobApplicantsPage() {
  const { id } = useParams();
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));

  const [job, setJob] = useState<Job | null>(null);
  const [applicants, setApplicants] = useState<EmployerApplicant[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<Record<number, ApplicationStatus>>({});
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [savingId, setSavingId] = useState<number | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }
    if (!token) {
      return;
    }

    const jobId = id;
    const activeToken = token;
    const controller = new AbortController();
    let isActive = true;

    async function loadData() {
      setIsLoading(true);
      setNotFound(false);
      setForbidden(false);
      setErrorMessage(null);
      try {
        const applicantsResult = await fetchJobApplicants(
          activeToken,
          jobId,
          { page, page_size: DEFAULT_PAGE_SIZE },
          controller.signal
        );
        const jobDetails = await fetchJobById(jobId, controller.signal, activeToken);

        if (!isActive || controller.signal.aborted) {
          return;
        }
        setJob(jobDetails);
        setApplicants(applicantsResult.items);
        setTotal(applicantsResult.total);

        const initialDrafts: Record<number, ApplicationStatus> = {};
        for (const item of applicantsResult.items) {
          initialDrafts[item.id] = item.status;
        }
        setDraftStatuses(initialDrafts);
      } catch (error: unknown) {
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiError && error.status === 403) {
          setForbidden(true);
        } else if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
          setNotFound(true);
        } else {
          setErrorMessage(
            extractApiErrorMessage(error, "Unable to load applicants for this job right now.")
          );
        }
      } finally {
        if (isActive && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadData();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [id, token, page]);

  async function handleStatusUpdate(applicant: EmployerApplicant) {
    if (!token) {
      return;
    }
    const nextStatus = draftStatuses[applicant.id] ?? applicant.status;
    setActionError(null);
    setActionSuccess(null);
    setSavingId(applicant.id);
    try {
      const updated = await updateApplicationStatus(token, applicant.id, nextStatus);
      setApplicants((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? { ...item, status: updated.status, updated_at: updated.updated_at }
            : item
        )
      );
      setActionSuccess(`Updated status for ${applicant.candidate_email} to ${updated.status}.`);
    } catch (error: unknown) {
      setActionError(
        extractApiErrorMessage(error, "Could not update the application status. Please try again.")
      );
    } finally {
      setSavingId(null);
    }
  }

  function handlePageChange(nextPage: number) {
    const next = new URLSearchParams();
    if (nextPage > 1) {
      next.set("page", String(nextPage));
    }
    setSearchParams(next);
  }

  if (isLoading) {
    return (
      <div className={styles.page}>
        <Card aria-busy="true">
          <div className={styles.loadingBox}>
            <Spinner label="Loading applicants" />
            <span>Loading applicants…</span>
          </div>
        </Card>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className={styles.page}>
        <Card>
          <h1 className={styles.title}>Access restricted</h1>
          <Alert variant="warning" title="Ownership required">
            You can only view and update applications for job postings owned by your employer
            account.
          </Alert>
          <div className={styles.actions}>
            <Link to="/employer/jobs" className={styles.linkButton}>
              Back to my jobs
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={styles.page}>
        <Card>
          <h1 className={styles.title}>Job posting not found</h1>
          <p className={styles.subtitle}>The requested job posting does not exist.</p>
          <div className={styles.actions}>
            <Link to="/employer/jobs" className={styles.linkButton}>
              Back to my jobs
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className={styles.page}>
        <Alert variant="error" title="Could not load applicants">
          {errorMessage}
        </Alert>
        <Link to="/employer/jobs" className={styles.backLink}>
          ← Back to my jobs
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <Link to="/employer/jobs" className={styles.backLink}>
        ← Back to my jobs
      </Link>

      <div className={styles.header}>
        <div className={styles.headingGroup}>
          <h1 className={styles.title}>
            Applicants{job ? ` — ${job.title}` : ""}
          </h1>
          <p className={styles.subtitle}>
            {job ? `${job.company_name} · ` : ""}
            {total === 1 ? "1 applicant" : `${total} applicants`}
          </p>
        </div>
        {job && (
          <StatusBadge
            tone={job.status === "Published" ? "success" : "warning"}
            label={job.status}
          />
        )}
      </div>

      {actionSuccess && (
        <Alert variant="success" title="Status updated">
          {actionSuccess}
        </Alert>
      )}

      {actionError && (
        <Alert variant="error" title="Update failed">
          {actionError}
        </Alert>
      )}

      {applicants.length === 0 ? (
        <Card>
          <h2 className={styles.emptyTitle}>No applications received yet</h2>
          <p className={styles.emptyBody}>
            Candidate applications submitted for this job posting will appear here for review.
          </p>
        </Card>
      ) : (
        <>
          <section aria-label="Job applicants" className={styles.list}>
            {applicants.map((applicant) => {
              const selectedStatus = draftStatuses[applicant.id] ?? applicant.status;
              const isSaving = savingId === applicant.id;

              return (
                <Card key={applicant.id} as="article" className={styles.applicantCard}>
                  <div className={styles.cardTop}>
                    <div>
                      <h2 className={styles.applicantEmail}>{applicant.candidate_email}</h2>
                      <p className={styles.submittedAt}>
                        Submitted{" "}
                        <time dateTime={applicant.created_at}>
                          {formatDateTime(applicant.created_at)}
                        </time>
                      </p>
                    </div>
                    <ApplicationStatusBadge status={applicant.status} />
                  </div>

                  <div>
                    <p className={styles.coverLetterLabel}>Cover letter</p>
                    <p className={styles.coverLetter}>{applicant.cover_letter}</p>
                  </div>

                  <p className={styles.resumeRow}>
                    <strong>Résumé: </strong>
                    {applicant.resume_url ? (
                      <a
                        href={applicant.resume_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.resumeLink}
                      >
                        {applicant.resume_url}
                      </a>
                    ) : (
                      <span>No résumé URL provided</span>
                    )}
                  </p>

                  <div className={styles.reviewControls}>
                    <div className={styles.statusSelectWrap}>
                      <SelectField
                        id={`status-${applicant.id}`}
                        label={`Review status for ${applicant.candidate_email}`}
                        options={STATUS_OPTIONS}
                        value={selectedStatus}
                        onChange={(event) =>
                          setDraftStatuses((prev) => ({
                            ...prev,
                            [applicant.id]: event.target.value as ApplicationStatus,
                          }))
                        }
                        disabled={isSaving}
                      />
                    </div>
                    <Button
                      variant="primary"
                      onClick={() => void handleStatusUpdate(applicant)}
                      disabled={isSaving || selectedStatus === applicant.status}
                    >
                      {isSaving ? "Saving…" : "Update status"}
                    </Button>
                  </div>
                </Card>
              );
            })}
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
