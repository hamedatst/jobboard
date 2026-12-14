import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchMyApplications } from "../api/applications";
import { ApiClientError } from "../api/client";
import { ApplicationStatusBadge } from "../components/ApplicationStatusBadge";
import { FormattedTime } from "../components/FormattedTime";
import { PaginationControls } from "../components/PaginationControls";
import { useAuth } from "../hooks/useAuth";
import type { CandidateApplicationListResponse } from "../types/application";
import styles from "./CandidateApplicationsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

export function CandidateApplicationsPage() {
  const { accessToken, refreshCurrentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawPage = searchParams.get("page");
  const parsedPage = rawPage ? Number.parseInt(rawPage, 10) : 1;
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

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
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Candidate Dashboard</p>
          <h1 className={styles.title}>My Applications</h1>
        </div>
        <Link className={styles.primaryLink} to="/">
          Browse published jobs
        </Link>
      </header>

      {isLoading && (
        <div className={styles.stateCard} role="status" aria-live="polite" aria-busy="true">
          <p>Loading your submitted applications...</p>
        </div>
      )}

      {!isLoading && errorMessage && (
        <div className={styles.bannerError} role="alert">
          <p>{errorMessage}</p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !errorMessage && applicationsData && applicationsData.items.length === 0 && (
        <div className={styles.stateCard} role="status">
          <p>You have not submitted any job applications yet.</p>
          <Link className={styles.primaryLink} to="/">
            Find open jobs
          </Link>
        </div>
      )}

      {!isLoading && !errorMessage && applicationsData && applicationsData.items.length > 0 && (
        <>
          <ul className={styles.list}>
            {applicationsData.items.map((item) => (
              <li key={item.id} className={styles.card}>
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
                  {item.job_status === "Closed" && <span>Posting status: Closed</span>}
                </div>

                <p className={styles.coverLetter}>{item.cover_letter}</p>

                {item.resume_url && (
                  <a
                    className={styles.resumeLink}
                    href={item.resume_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View submitted résumé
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
