import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { fetchMyApplications } from "../api/applications";
import { ApiError } from "../api/client";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { Pagination } from "../components/ui/Pagination";
import { StatusBadge, type BadgeTone } from "../components/ui/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import type { ApplicationStatus, CandidateApplication } from "../types/applications";
import type { PaginatedResponse } from "../types/jobs";
import styles from "./CandidateApplicationsPage.module.css";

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

export function CandidateApplicationsPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activePage = parsePage(searchParams.get("page"));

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
        <Link to="/" className={styles.browseLink}>
          Browse published jobs
        </Link>
      </div>

      {isLoading && (
        <Alert
          tone="info"
          title="Loading your applications"
          message="Fetching your submitted job applications."
          role="status"
        />
      )}

      {!isLoading && errorMessage && (
        <Alert tone="danger" title="Could not load applications" message={errorMessage} role="alert" />
      )}

      {!isLoading && !errorMessage && data && data.items.length === 0 && (
        <Card className={styles.emptyCard}>
          <h2 className={styles.emptyTitle}>No applications submitted yet</h2>
          <p className={styles.emptyText}>
            Explore published job listings and submit an application to see it tracked here.
          </p>
          <Link to="/" className={styles.browseLink}>
            Find open jobs
          </Link>
        </Card>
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
                    tone={statusBadgeTone(application.status)}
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
