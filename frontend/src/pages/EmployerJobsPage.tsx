import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { fetchEmployerJobs, updateJob } from "../api/jobs";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Pagination } from "../components/ui/Pagination";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import type { Job, PaginatedResponse } from "../types/jobs";
import styles from "./EmployerJobsPage.module.css";

interface DashboardLocationState {
  notice?: string;
}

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

export function EmployerJobsPage() {
  const { token } = useAuth();
  const location = useLocation();
  const locationState = (location.state as DashboardLocationState | null) ?? null;
  const [searchParams, setSearchParams] = useSearchParams();
  const activePage = parsePage(searchParams.get("page"));

  const [data, setData] = useState<PaginatedResponse<Job> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closingJobId, setClosingJobId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(locationState?.notice ?? null);

  const loadJobs = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) {
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await fetchEmployerJobs(token, activePage, DEFAULT_PAGE_SIZE, signal);
        if (!signal?.aborted) {
          setData(result);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Unable to load your job postings. Please try again.",
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [activePage, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadJobs(controller.signal);
    return () => controller.abort();
  }, [loadJobs]);

  async function handleCloseJob(job: Job) {
    if (!token) {
      return;
    }
    setClosingJobId(job.id);
    setErrorMessage(null);
    setFeedback(null);
    try {
      const updated = await updateJob(token, job.id, { status: "Closed" });
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
            }
          : prev,
      );
      setFeedback(`"${updated.title}" has been closed and removed from public search.`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : "Unable to close the job posting. Please try again.",
      );
    } finally {
      setClosingJobId(null);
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
      <div className={styles.headerRow}>
        <div>
          <h1 className={styles.title}>Employer job dashboard</h1>
          <p className={styles.subtitle}>
            Create, edit, and manage your published and closed job postings.
          </p>
        </div>
        <Link to="/employer/jobs/new" className={styles.createLink}>
          Post a new job
        </Link>
      </div>

      {feedback && (
        <Alert tone="success" title="Updated" message={feedback} role="status" />
      )}

      {isLoading && (
        <Alert
          tone="info"
          title="Loading your job postings"
          message="Fetching your published and closed listings."
          role="status"
        />
      )}

      {!isLoading && errorMessage && (
        <Alert tone="danger" title="Error" message={errorMessage} role="alert" />
      )}

      {!isLoading && !errorMessage && data && data.items.length === 0 && (
        <Card className={styles.emptyCard}>
          <h2 className={styles.emptyTitle}>You have not posted any jobs yet</h2>
          <p className={styles.emptyText}>
            Publish your first job opening so candidates can discover and apply to it.
          </p>
          <Link to="/employer/jobs/new" className={styles.createLink}>
            Create your first job
          </Link>
        </Card>
      )}

      {!isLoading && !errorMessage && data && data.items.length > 0 && (
        <>
          <div className={styles.jobList}>
            {data.items.map((job) => (
              <Card key={job.id} as="article" className={styles.jobRow}>
                <div className={styles.jobTop}>
                  <div className={styles.jobInfo}>
                    <h2 className={styles.jobTitle}>
                      <Link to={`/jobs/${job.id}`} className={styles.jobTitleLink}>
                        {job.title}
                      </Link>
                    </h2>
                    <p className={styles.jobMeta}>
                      {job.company_name} &middot; {job.location} &middot; {job.work_mode} &middot;{" "}
                      {job.employment_type} &middot; Created{" "}
                      <time dateTime={job.created_at}>{formatDate(job.created_at)}</time>
                    </p>
                  </div>
                  <StatusBadge
                    tone={job.status === "Published" ? "success" : "neutral"}
                    label={job.status}
                  />
                </div>

                <div className={styles.jobActions}>
                  <Link
                    to={`/employer/jobs/${job.id}/applicants`}
                    className={styles.actionLink}
                  >
                    View applicants
                  </Link>
                  <Link to={`/jobs/${job.id}`} className={styles.actionLink}>
                    View details
                  </Link>
                  <Link to={`/employer/jobs/${job.id}/edit`} className={styles.actionLink}>
                    Edit job
                  </Link>
                  {job.status === "Published" && (
                    <Button
                      variant="secondary"
                      disabled={closingJobId === job.id}
                      onClick={() => handleCloseJob(job)}
                    >
                      {closingJobId === job.id ? "Closing..." : "Close job"}
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>

          <Pagination
            page={data.page}
            pageSize={data.page_size}
            total={data.total}
            onPageChange={handlePageChange}
          />
        </>
      )}
    </div>
  );
}
