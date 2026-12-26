import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { fetchJobApplications, updateApplicationStatus } from "../api/applications";
import { ApiError } from "../api/client";
import { fetchJobById } from "../api/jobs";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Pagination } from "../components/ui/Pagination";
import { StatusBadge, type BadgeTone } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type EmployerApplication,
} from "../types/applications";
import type { Job, PaginatedResponse } from "../types/jobs";
import styles from "./JobApplicantsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

function parsePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function statusBadgeTone(status: ApplicationStatus): BadgeTone {
  if (status === "Reviewed") {
    return "success";
  }
  if (status === "Rejected") {
    return "danger";
  }
  return "neutral";
}

export function JobApplicantsPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activePage = parsePage(searchParams.get("page"));

  const [job, setJob] = useState<Job | null>(null);
  const [data, setData] = useState<PaginatedResponse<EmployerApplication> | null>(null);
  const [draftStatuses, setDraftStatuses] = useState<Record<number, ApplicationStatus>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!id || !token) {
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setAccessDenied(false);
    setErrorMessage(null);

    void Promise.all([
      fetchJobById(id, controller.signal, token).catch(() => null),
      fetchJobApplications(token, id, activePage, DEFAULT_PAGE_SIZE, controller.signal),
    ])
      .then(([jobInfo, appsPage]) => {
        if (controller.signal.aborted) {
          return;
        }
        setJob(jobInfo);
        setData(appsPage);
        const nextDrafts: Record<number, ApplicationStatus> = {};
        for (const item of appsPage.items) {
          nextDrafts[item.id] = item.status;
        }
        setDraftStatuses(nextDrafts);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiError && error.status === 403) {
          setAccessDenied(true);
          return;
        }
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Unable to load applicants for this job posting.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [activePage, id, token]);

  async function handleStatusSubmit(event: FormEvent, application: EmployerApplication) {
    event.preventDefault();
    if (!token) {
      return;
    }
    const desiredStatus = draftStatuses[application.id] ?? application.status;
    setSavingId(application.id);
    setErrorMessage(null);
    setFeedback(null);

    try {
      const updated = await updateApplicationStatus(token, application.id, desiredStatus);
      setData((prev) =>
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
      setFeedback(`Updated ${application.candidate_email}'s application to ${updated.status}.`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : "Unable to update application status. Please try again.",
      );
    } finally {
      setSavingId(null);
    }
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

  return (
    <div className={styles.page}>
      <Link to="/employer/jobs" className={styles.backLink}>
        &larr; Back to employer dashboard
      </Link>

      <div className={styles.headerRow}>
        <div>
          <h1 className={styles.title}>
            {job ? `Applicants for ${job.title}` : "Job applicants"}
          </h1>
          <p className={styles.subtitle}>
            Review candidate submissions and update each application&apos;s review status.
          </p>
        </div>
        {job && (
          <StatusBadge
            tone={job.status === "Published" ? "success" : "neutral"}
            label={job.status}
          />
        )}
      </div>

      {feedback && <Alert tone="success" title="Status updated" message={feedback} role="status" />}

      {isLoading && (
        <Alert
          tone="info"
          title="Loading applicants"
          message="Retrieving candidate applications for this job."
          role="status"
        />
      )}

      {!isLoading && accessDenied && (
        <Card as="section" ariaLabelledBy="applicants-restricted-heading">
          <h2 id="applicants-restricted-heading" className={styles.emptyTitle}>
            Access restricted
          </h2>
          <Alert
            tone="danger"
            title="Not your job posting"
            message="You can only view and review applicants for your own job postings."
            role="alert"
          />
        </Card>
      )}

      {!isLoading && !accessDenied && errorMessage && (
        <Alert tone="danger" title="Error loading applicants" message={errorMessage} role="alert" />
      )}

      {!isLoading && !accessDenied && !errorMessage && data && data.items.length === 0 && (
        <Card className={styles.emptyCard}>
          <h2 className={styles.emptyTitle}>No applicants yet</h2>
          <p className={styles.emptyText}>
            Candidate applications submitted to this job will appear here for review.
          </p>
        </Card>
      )}

      {!isLoading && !accessDenied && !errorMessage && data && data.items.length > 0 && (
        <>
          <div className={styles.list}>
            {data.items.map((application) => {
              const selectedStatus = draftStatuses[application.id] ?? application.status;
              const isUnchanged = selectedStatus === application.status;
              const isSaving = savingId === application.id;

              return (
                <Card key={application.id} as="article" className={styles.applicantCard}>
                  <div className={styles.applicantTop}>
                    <div className={styles.applicantInfo}>
                      <h2 className={styles.applicantEmail}>{application.candidate_email}</h2>
                      <p className={styles.submittedDate}>
                        Submitted on{" "}
                        <time dateTime={application.created_at}>
                          {formatDate(application.created_at)}
                        </time>
                      </p>
                    </div>
                    <StatusBadge
                      tone={statusBadgeTone(application.status)}
                      label={application.status}
                    />
                  </div>

                  <p className={styles.coverLetter}>{application.cover_letter}</p>

                  <div className={styles.controlsRow}>
                    <div className={styles.resumeMeta}>
                      {application.resume_url ? (
                        <a
                          href={application.resume_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open applicant résumé
                        </a>
                      ) : (
                        <span>No résumé link provided</span>
                      )}
                    </div>

                    <form
                      onSubmit={(event) => handleStatusSubmit(event, application)}
                      className={styles.statusForm}
                    >
                      <div className={styles.selectGroup}>
                        <label
                          htmlFor={`status-${application.id}`}
                          className={styles.selectLabel}
                        >
                          Review status
                        </label>
                        <select
                          id={`status-${application.id}`}
                          aria-label={`Application status for ${application.candidate_email}`}
                          className={styles.select}
                          value={selectedStatus}
                          disabled={isSaving}
                          onChange={(event) =>
                            setDraftStatuses((prev) => ({
                              ...prev,
                              [application.id]: event.target.value as ApplicationStatus,
                            }))
                          }
                        >
                          {APPLICATION_STATUSES.map((statusOption) => (
                            <option key={statusOption} value={statusOption}>
                              {statusOption}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Button type="submit" disabled={isSaving || isUnchanged}>
                        {isSaving ? "Saving..." : "Update status"}
                      </Button>
                    </form>
                  </div>
                </Card>
              );
            })}
          </div>

          <Pagination
            page={data.page}
            pageSize={data.page_size}
            total={data.total}
            onPageChange={handlePageChange}
            itemLabel="applications"
          />
        </>
      )}
    </div>
  );
}
