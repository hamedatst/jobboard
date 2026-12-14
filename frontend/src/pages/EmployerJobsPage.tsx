import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { fetchEmployerJobs, updateJob } from "../api/jobs";
import { FormattedTime } from "../components/FormattedTime";
import { JobMetaChips } from "../components/JobMetaChips";
import { JobStatusBadge } from "../components/JobStatusBadge";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../hooks/useAuth";
import type { JobListResponse } from "../types/job";
import styles from "./EmployerJobsPage.module.css";

interface EmployerLocationState {
  notice?: string;
}

const DEFAULT_PAGE_SIZE = 10;

export function EmployerJobsPage() {
  const { accessToken, refreshCurrentUser } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawPage = searchParams.get("page");
  const parsedPage = rawPage ? Number.parseInt(rawPage, 10) : 1;
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const locationState = (location.state as EmployerLocationState | null) ?? null;

  const [jobsData, setJobsData] = useState<JobListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(
    locationState?.notice ?? null,
  );
  const [closingJobId, setClosingJobId] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    fetchEmployerJobs(accessToken, page, DEFAULT_PAGE_SIZE, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setJobsData(result);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiClientError && error.statusCode === 401) {
          void refreshCurrentUser();
          return;
        }
        const message =
          error instanceof ApiClientError
            ? error.message
            : "Unable to load your job postings right now.";
        setErrorMessage(message);
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [accessToken, page, reloadNonce, refreshCurrentUser]);

  const handleCloseJob = async (jobId: number, jobTitle: string) => {
    if (!accessToken) {
      return;
    }
    setClosingJobId(jobId);
    setErrorMessage(null);
    setNoticeMessage(null);

    try {
      const updated = await updateJob(accessToken, jobId, { status: "Closed" });
      setJobsData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
            }
          : prev,
      );
      setNoticeMessage(`Closed job posting "${jobTitle}".`);
    } catch (error) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        await refreshCurrentUser();
        return;
      }
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to close the job posting right now.";
      setErrorMessage(message);
    } finally {
      setClosingJobId(null);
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
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Employer Dashboard</p>
          <h1 className={styles.title}>My Job Postings</h1>
        </div>
        <Link className={styles.primaryLink} to="/employer/jobs/new">
          Post a new job
        </Link>
      </header>

      {noticeMessage && (
        <div className={`${styles.banner} ${styles.bannerSuccess}`} role="status" aria-live="polite">
          {noticeMessage}
        </div>
      )}

      {errorMessage && (
        <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
          {errorMessage}
        </div>
      )}

      {isLoading && (
        <div className={styles.stateCard} role="status" aria-live="polite" aria-busy="true">
          <p>Loading your job postings...</p>
        </div>
      )}

      {!isLoading && !errorMessage && jobsData && jobsData.items.length === 0 && (
        <div className={styles.stateCard} role="status">
          <p>You have not created any job postings yet.</p>
          <Link className={styles.primaryLink} to="/employer/jobs/new">
            Post your first job
          </Link>
        </div>
      )}

      {!isLoading && errorMessage && !jobsData && (
        <div className={styles.stateCard}>
          <button
            type="button"
            className={styles.secondaryLink}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry loading jobs
          </button>
        </div>
      )}

      {!isLoading && jobsData && jobsData.items.length > 0 && (
        <>
          <ul className={styles.jobList}>
            {jobsData.items.map((job) => (
              <li key={job.id} className={styles.jobCard}>
                <div className={styles.jobHeader}>
                  <div className={styles.jobTitleGroup}>
                    <h2 className={styles.jobTitle}>
                      <Link className={styles.jobLink} to={`/jobs/${job.id}`}>
                        {job.title}
                      </Link>
                    </h2>
                    <p className={styles.companyName}>{job.company_name}</p>
                  </div>
                  <JobStatusBadge status={job.status} />
                </div>

                <JobMetaChips
                  location={job.location}
                  workMode={job.work_mode}
                  employmentType={job.employment_type}
                />

                <p className={styles.metaRow}>
                  Posted <FormattedTime isoString={job.created_at} format="date" /> · Updated{" "}
                  <FormattedTime isoString={job.updated_at} format="date" />
                </p>

                <div className={styles.actions}>
                  <Link
                    className={styles.secondaryLink}
                    to={`/employer/jobs/${job.id}/applicants`}
                  >
                    View applicants
                  </Link>
                  <Link className={styles.secondaryLink} to={`/employer/jobs/${job.id}/edit`}>
                    Edit job
                  </Link>
                  <Link className={styles.secondaryLink} to={`/jobs/${job.id}`}>
                    View details
                  </Link>
                  {job.status === "Published" && (
                    <button
                      type="button"
                      className={styles.closeButton}
                      onClick={() => handleCloseJob(job.id, job.title)}
                      disabled={closingJobId === job.id}
                    >
                      {closingJobId === job.id ? "Closing..." : "Close job"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <PaginationControls
            page={jobsData.page}
            pageSize={jobsData.page_size}
            total={jobsData.total}
            ariaLabel="Employer jobs pagination"
            onPageChange={handlePageChange}
          />
        </>
      )}
    </div>
  );
}
