import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchMyApplications } from "../api/applications";
import { ApiClientError } from "../api/client";
import { ApplicationStatusBadge } from "../components/ApplicationStatusBadge";
import { FormattedTime } from "../components/FormattedTime";
import { ExternalLinkIcon } from "../components/Icons";
import { PageHeader } from "../components/PageHeader";
import { PaginationControls } from "../components/PaginationControls";
import { StatePanel } from "../components/StatePanel";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import type { CandidateApplicationListResponse } from "../types/application";
import { parsePositivePage } from "../utils/navigation";
import styles from "./CandidateApplicationsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

export function CandidateApplicationsPage() {
  useDocumentTitle("My Applications");
  const { accessToken, refreshCurrentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePositivePage(searchParams.get("page"));

  const [applicationsData, setApplicationsData] =
    useState<CandidateApplicationListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    fetchMyApplications(accessToken, page, DEFAULT_PAGE_SIZE, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setApplicationsData(result);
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
            : "Unable to load your applications right now.";
        setErrorMessage(message);
        setIsLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [accessToken, page, reloadNonce, refreshCurrentUser]);

  const handlePageChange = (nextPage: number) => {
    const params = new URLSearchParams();
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    setSearchParams(params);
  };

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Candidate Dashboard"
        title="My Applications"
        aside={
          <Link className={ui.primaryButton} to="/">
            Browse published jobs
          </Link>
        }
      />

      {isLoading && (
        <StatePanel tone="loading">
          <p>Loading your submitted applications...</p>
        </StatePanel>
      )}

      {!isLoading && errorMessage && (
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

      {!isLoading && !errorMessage && applicationsData && applicationsData.items.length === 0 && (
        <StatePanel
          tone="empty"
          action={
            page > 1 && applicationsData.total > 0 ? (
              <button
                type="button"
                className={ui.primaryButton}
                onClick={() => handlePageChange(1)}
              >
                Go to first page
              </button>
            ) : (
              <Link className={ui.primaryButton} to="/">
                Find open jobs
              </Link>
            )
          }
        >
          <p>
            {page > 1 && applicationsData.total > 0
              ? "No applications on this page."
              : "You have not submitted any job applications yet."}
          </p>
        </StatePanel>
      )}

      {!isLoading && !errorMessage && applicationsData && applicationsData.items.length > 0 && (
        <>
          <ul className={styles.list}>
            {applicationsData.items.map((item) => (
              <li key={item.id} className={`${ui.card} ${styles.card}`}>
                <div className={styles.cardHeader}>
                  <div className={styles.titleGroup}>
                    <h2 className={styles.jobTitle}>
                      {item.job_status === "Published" ? (
                        <Link className={styles.jobLink} to={`/jobs/${item.job_id}`}>
                          {item.job_title}
                        </Link>
                      ) : (
                        item.job_title
                      )}
                    </h2>
                    <p className={styles.companyName}>{item.company_name}</p>
                  </div>
                  <ApplicationStatusBadge status={item.status} />
                </div>

                <div className={styles.metaRow}>
                  <span>
                    Submitted: <FormattedTime isoString={item.created_at} />
                  </span>
                  {item.job_status === "Closed" && (
                    <span className={styles.closedNotice}>Posting status: Closed</span>
                  )}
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
                    <span>View submitted résumé</span>
                    <ExternalLinkIcon />
                  </a>
                )}
              </li>
            ))}
          </ul>

          <PaginationControls
            page={applicationsData.page}
            pageSize={applicationsData.page_size}
            total={applicationsData.total}
            ariaLabel="Candidate applications pagination"
            onPageChange={handlePageChange}
          />
        </>
      )}
    </div>
  );
}
