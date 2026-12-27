import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { fetchMyApplications } from "../api/applications";
import { ApiError } from "../api/client";
import { Alert } from "../components/ui/Alert";
import { LinkButton } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { LoadingState } from "../components/ui/LoadingState";
import { Pagination } from "../components/ui/Pagination";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { CandidateApplication } from "../types/applications";
import type { PaginatedResponse } from "../types/jobs";
import { formatDate, getApplicationStatusTone, parsePageParam } from "../utils/format";
import styles from "./CandidateApplicationsPage.module.css";

const DEFAULT_PAGE_SIZE = 10;

export function CandidateApplicationsPage() {
  usePageTitle("My applications");
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activePage = parsePageParam(searchParams.get("page"));

  const [data, setData] = useState<PaginatedResponse<CandidateApplication> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    void fetchMyApplications(token, activePage, DEFAULT_PAGE_SIZE, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Unable to load your applications right now. Please try again.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [activePage, token]);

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
          <h1 className={styles.title}>My applications</h1>
          <p className={styles.subtitle}>
            Track the jobs you have applied for and follow each employer&apos;s review status.
          </p>
        </div>
        <LinkButton to="/">Browse published jobs</LinkButton>
      </div>

      {isLoading && (
        <LoadingState
          title="Loading your applications"
          message="Fetching your submitted job applications."
        />
      )}

      {!isLoading && errorMessage && (
        <Alert tone="danger" title="Could not load applications" message={errorMessage} role="alert" />
      )}

      {!isLoading && !errorMessage && data && data.items.length === 0 && (
        <EmptyState
          title="No applications submitted yet"
          description="Explore published job listings and submit an application to see it tracked here."
          action={<LinkButton to="/">Find open jobs</LinkButton>}
        />
      )}

      {!isLoading && !errorMessage && data && data.items.length > 0 && (
        <>
          <div className={styles.list}>
            {data.items.map((application) => (
              <Card key={application.id} as="article" className={styles.itemCard}>
                <div className={styles.itemHeader}>
                  <div className={styles.jobInfo}>
                    <h2 className={styles.jobTitle}>{application.job_title}</h2>
                    <p className={styles.date}>
                      Submitted on{" "}
                      <time dateTime={application.created_at}>
                        {formatDate(application.created_at)}
                      </time>
                    </p>
                  </div>
                  <StatusBadge
                    tone={getApplicationStatusTone(application.status)}
                    label={application.status}
                  />
                </div>

                <p className={styles.coverLetter}>{application.cover_letter}</p>

                <div className={styles.itemFooter}>
                  <span>
                    {application.resume_url ? (
                      <a
                        href={application.resume_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View submitted résumé
                      </a>
                    ) : (
                      "No résumé link attached"
                    )}
                  </span>
                  <Link to={`/jobs/${application.job_id}`}>View job posting</Link>
                </div>
              </Card>
            ))}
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
