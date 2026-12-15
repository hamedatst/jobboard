import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchMyApplications } from "../api/applications";
import { extractApiErrorMessage } from "../api/client";
import { ApplicationStatusBadge } from "../components/applications/ApplicationStatusBadge";
import { Alert } from "../components/ui/Alert";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { LoadingState } from "../components/ui/LoadingState";
import { PageHeader } from "../components/ui/PageHeader";
import { Pagination } from "../components/ui/Pagination";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { CandidateApplication } from "../types/application";
import { formatDateTime } from "../utils/date";
import { parsePositivePage } from "../utils/pagination";
import styles from "./CandidateApplicationsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

export function CandidateApplicationsPage() {
  usePageTitle("My Applications");

  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePositivePage(searchParams.get("page"));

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
      <PageHeader
        title="My Applications"
        subtitle="Track the submission date and current review status of your job applications."
        trailing={<ButtonLink to="/">Browse published jobs</ButtonLink>}
      />

      {errorMessage && (
        <Alert variant="error" title="Could not load applications">
          {errorMessage}
        </Alert>
      )}

      {isLoading && (
        <LoadingState
          label="Loading your applications"
          message="Loading your submitted applications…"
        />
      )}

      {!isLoading && !errorMessage && applications.length === 0 && (
        <EmptyState
          title="No applications submitted yet"
          description="Explore published job opportunities and submit an application to track your progress here."
          action={<ButtonLink to="/">Browse published jobs</ButtonLink>}
        />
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
