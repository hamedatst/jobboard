import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchMyApplications } from "../api/applications";
import { extractApiErrorMessage } from "../api/client";
import { ApplicationStatusBadge } from "../components/applications/ApplicationStatusBadge";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { Pagination } from "../components/ui/Pagination";
import { Spinner } from "../components/ui/Spinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import type { CandidateApplication } from "../types/application";
import { formatDateTime } from "../utils/date";
import styles from "./CandidateApplicationsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

function parsePage(raw: string | null): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function CandidateApplicationsPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get("page"));

  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }

    const activeToken = token;
    const controller = new AbortController();
    let isActive = true;

    async function loadApplications() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await fetchMyApplications(
          activeToken,
          { page, page_size: DEFAULT_PAGE_SIZE },
          controller.signal
        );
        if (!isActive || controller.signal.aborted) {
          return;
        }
        setApplications(result.items);
        setTotal(result.total);
      } catch (error: unknown) {
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setErrorMessage(
          extractApiErrorMessage(error, "Unable to load your submitted applications right now.")
        );
      } finally {
        if (isActive && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadApplications();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [token, page]);

  function handlePageChange(nextPage: number) {
    const next = new URLSearchParams();
    if (nextPage > 1) {
      next.set("page", String(nextPage));
    }
    setSearchParams(next);
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headingGroup}>
          <h1 className={styles.title}>My Applications</h1>
          <p className={styles.subtitle}>
            Track the submission date and current review status of your job applications.
          </p>
        </div>
        <Link to="/" className={styles.primaryLink}>
          Browse published jobs
        </Link>
      </div>

      {errorMessage && (
        <Alert variant="error" title="Could not load applications">
          {errorMessage}
        </Alert>
      )}

      {isLoading && (
        <Card aria-busy="true">
          <div className={styles.loadingBox}>
            <Spinner label="Loading your applications" />
            <span>Loading your submitted applications…</span>
          </div>
        </Card>
      )}

      {!isLoading && !errorMessage && applications.length === 0 && (
        <Card>
          <div className={styles.emptyState}>
            <h2 className={styles.emptyTitle}>No applications submitted yet</h2>
            <p className={styles.emptyBody}>
              Explore published job opportunities and submit an application to track your progress
              here.
            </p>
            <Link to="/" className={styles.primaryLink}>
              Browse published jobs
            </Link>
          </div>
        </Card>
      )}

      {!isLoading && !errorMessage && applications.length > 0 && (
        <>
          <section aria-label="Submitted applications" className={styles.list}>
            {applications.map((application) => (
              <Card key={application.id} as="article" className={styles.cardBody}>
                <div className={styles.cardTop}>
                  <div className={styles.titleGroup}>
                    <h2 className={styles.jobTitle}>
                      {application.job_status === "Published" ? (
                        <Link to={`/jobs/${application.job_id}`} className={styles.jobLink}>
                          {application.job_title}
                        </Link>
                      ) : (
                        application.job_title
                      )}
                    </h2>
                    <p className={styles.meta}>{application.company_name}</p>
                  </div>

                  <div className={styles.badges}>
                    <ApplicationStatusBadge status={application.status} />
                    {application.job_status === "Closed" && (
                      <StatusBadge tone="warning" label="Job closed" />
                    )}
                  </div>
                </div>

                <p className={styles.coverLetter}>{application.cover_letter}</p>

                <div className={styles.cardFooter}>
                  <span>
                    Submitted{" "}
                    <time dateTime={application.created_at}>
                      {formatDateTime(application.created_at)}
                    </time>
                  </span>
                  {application.resume_url ? (
                    <a
                      href={application.resume_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.resumeLink}
                    >
                      Open résumé link
                    </a>
                  ) : (
                    <span>No résumé link attached</span>
                  )}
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
