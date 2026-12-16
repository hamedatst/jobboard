import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { extractApiErrorMessage } from "../api/client";
import { fetchEmployerJobs, updateJob } from "../api/jobs";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { LoadingState } from "../components/ui/LoadingState";
import { PageHeader } from "../components/ui/PageHeader";
import { Pagination } from "../components/ui/Pagination";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { Job } from "../types/job";
import { formatDateTime } from "../utils/date";
import { parsePositivePage } from "../utils/pagination";
import styles from "./EmployerJobsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

function readSuccessMessage(state: unknown): string | null {
  if (typeof state === "object" && state !== null) {
    const msg = (state as { successMessage?: unknown }).successMessage;
    if (typeof msg === "string" && msg.trim().length > 0) {
      return msg;
    }
  }
  return null;
}

export function EmployerJobsPage() {
  usePageTitle("Employer Job Management");

  const { token } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePositivePage(searchParams.get("page"));

  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(() =>
    readSuccessMessage(location.state)
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [closingJobId, setClosingJobId] = useState<number | null>(null);

  useEffect(() => {
    const incoming = readSuccessMessage(location.state);
    if (incoming) {
      setActionMessage(incoming);
    }
  }, [location.state]);

  useEffect(() => {
    if (!token) {
      return;
    }

    const activeToken = token;
    const controller = new AbortController();
    let isActive = true;

    async function loadEmployerJobs() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await fetchEmployerJobs(
          activeToken,
          { page, page_size: DEFAULT_PAGE_SIZE },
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
          extractApiErrorMessage(error, "Unable to load your job postings right now.")
        );
      } finally {
        if (isActive && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadEmployerJobs();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [token, page]);

  async function handleCloseJob(job: Job) {
    if (!token) {
      return;
    }
    setActionError(null);
    setActionMessage(null);
    setClosingJobId(job.id);
    try {
      const updated = await updateJob(token, job.id, { status: "Closed" });
      setJobs((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setActionMessage(`"${updated.title}" has been closed and removed from public listings.`);
    } catch (error: unknown) {
      setActionError(
        extractApiErrorMessage(error, "Could not close this job posting. Please try again.")
      );
    } finally {
      setClosingJobId(null);
    }
  }

  function handlePageChange(nextPage: number) {
    const next = new URLSearchParams();
    if (nextPage > 1) {
      next.set("page", String(nextPage));
    }
    setSearchParams(next);
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Employer Job Management"
        subtitle={
          total > 0
            ? `Managing ${total === 1 ? "1 job posting" : `${total} job postings`} across published and closed listings.`
            : "Create, edit, and close your published and closed job postings."
        }
        trailing={<ButtonLink to="/employer/jobs/new">Post a new job</ButtonLink>}
      />

      {actionMessage && (
        <Alert variant="success" title="Updated">
          {actionMessage}
        </Alert>
      )}

      {actionError && (
        <Alert variant="error" title="Action failed">
          {actionError}
        </Alert>
      )}

      {errorMessage && (
        <Alert variant="error" title="Could not load your jobs">
          {errorMessage}
        </Alert>
      )}

      {isLoading && (
        <LoadingState label="Loading employer jobs" message="Loading your job postings…" />
      )}

      {!isLoading && !errorMessage && jobs.length === 0 && (
        <EmptyState
          title="No job postings yet"
          description="Publish your first opportunity to make it visible to candidates in public search."
          action={<ButtonLink to="/employer/jobs/new">Post your first job</ButtonLink>}
        />
      )}

      {!isLoading && !errorMessage && jobs.length > 0 && (
        <>
          <section aria-label="Your job postings" className={styles.list}>
            {jobs.map((job) => (
              <Card key={job.id} as="article" className={styles.jobRow}>
                <div className={styles.rowTop}>
                  <div className={styles.jobTitleGroup}>
                    <h2 className={styles.jobTitle}>
                      <Link to={`/jobs/${job.id}`} className={styles.jobTitleLink}>
                        {job.title}
                      </Link>
                    </h2>
                    <p className={styles.jobMeta}>
                      {job.company_name} · {job.location} · {job.work_mode} · {job.employment_type}
                    </p>
                  </div>
                  <StatusBadge
                    tone={job.status === "Published" ? "success" : "warning"}
                    label={job.status}
                  />
                </div>

                <div className={styles.rowFooter}>
                  <span className={styles.timestamps}>
                    Posted <time dateTime={job.created_at}>{formatDateTime(job.created_at)}</time> ·
                    Updated <time dateTime={job.updated_at}>{formatDateTime(job.updated_at)}</time>
                  </span>

                  <div className={styles.rowActions}>
                    <ButtonLink
                      to={`/employer/jobs/${job.id}/applicants`}
                      variant="secondary"
                    >
                      Applicants
                    </ButtonLink>
                    <ButtonLink to={`/jobs/${job.id}`} variant="secondary">
                      View
                    </ButtonLink>
                    <ButtonLink to={`/employer/jobs/${job.id}/edit`} variant="secondary">
                      Edit
                    </ButtonLink>
                    {job.status === "Published" && (
                      <Button
                        variant="secondary"
                        onClick={() => void handleCloseJob(job)}
                        disabled={closingJobId === job.id}
                      >
                        {closingJobId === job.id ? "Closing…" : "Close job"}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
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
