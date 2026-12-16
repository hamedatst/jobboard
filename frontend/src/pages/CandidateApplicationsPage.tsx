import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCandidateApplications } from '../api/applications';
import { ApiError } from '../api/client';
import { formatShortDate } from '../components/jobs/JobCard';
import { Alert } from '../components/ui/Alert';
import { Badge, type BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import type { ApplicationStatus, CandidateApplicationListResponse } from '../types/applications';

const DEFAULT_PAGE_SIZE = 10;

export function applicationStatusBadge(status: ApplicationStatus): {
  variant: BadgeVariant;
  label: ApplicationStatus;
} {
  if (status === 'Reviewed') {
    return { variant: 'success', label: 'Reviewed' };
  }
  if (status === 'Rejected') {
    return { variant: 'error', label: 'Rejected' };
  }
  return { variant: 'neutral', label: 'Submitted' };
}

export function CandidateApplicationsPage() {
  const { token } = useAuth();
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<CandidateApplicationListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadApplications = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      if (!token) {
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await fetchCandidateApplications(token, targetPage, DEFAULT_PAGE_SIZE, signal);
        setResults(data);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setResults(null);
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Unable to load your applications right now. Please try again.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadApplications(page, controller.signal);
    return () => controller.abort();
  }, [loadApplications, page]);

  return (
    <div className="page-stack">
      <section className="hero hero--row" aria-labelledby="candidate-apps-heading">
        <div>
          <h1 id="candidate-apps-heading" className="hero__title">
            My Applications
          </h1>
          <p className="hero__subtitle">
            Track the status of every job application you have submitted.
          </p>
        </div>

        <div>
          <Link to="/" className="btn btn--secondary">
            Browse Jobs
          </Link>
        </div>
      </section>

      {isLoading ? (
        <Card>
          <Spinner label="Loading your submitted applications…" />
        </Card>
      ) : null}

      {!isLoading && errorMessage ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Could not load your applications">
              {errorMessage}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadApplications(page)}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && !errorMessage && results ? (
        <section aria-label="Submitted applications" className="page-stack">
          <div className="results-bar">
            <p className="results-bar__count" role="status" aria-live="polite">
              {results.total} {results.total === 1 ? 'application' : 'applications'} submitted
            </p>
            <span className="results-bar__sort">Sorted newest first</span>
          </div>

          {results.items.length === 0 ? (
            <Card>
              <div className="empty-state">
                <h2 className="section-title">No applications yet</h2>
                <p className="empty-state__desc">
                  Explore open roles and submit your first application to track it here.
                </p>
                <Link to="/" className="btn btn--primary">
                  Browse published jobs
                </Link>
              </div>
            </Card>
          ) : (
            <div className="job-list">
              {results.items.map((application) => {
                const badge = applicationStatusBadge(application.status);
                const jobIsClosed = application.job_status === 'Closed';
                return (
                  <article key={application.id} className="card job-card">
                    <div className="job-card__header">
                      <div className="job-card__heading">
                        <h2 className="job-card__title">
                          {jobIsClosed ? (
                            <span>{application.job_title || 'Job posting'}</span>
                          ) : (
                            <Link
                              to={`/jobs/${application.job_id}`}
                              className="job-card__title-link"
                            >
                              {application.job_title || 'Job posting'}
                            </Link>
                          )}
                        </h2>
                        <p className="job-card__company">
                          {application.company_name ? `${application.company_name} · ` : ''}
                          Submitted{' '}
                          <time dateTime={application.created_at}>
                            {formatShortDate(application.created_at)}
                          </time>
                        </p>
                      </div>

                      <div className="job-card__badges">
                        <Badge variant={badge.variant} label={badge.label} />
                        {jobIsClosed ? <Badge variant="warning" label="Job Closed" /> : null}
                      </div>
                    </div>

                    <p className="application-cover-letter">{application.cover_letter}</p>

                    <div className="job-card__footer">
                      <span className="job-card__date">
                        {application.resume_url ? (
                          <a
                            href={application.resume_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View submitted résumé link
                          </a>
                        ) : (
                          'No résumé URL provided'
                        )}
                      </span>
                      {!jobIsClosed ? (
                        <Link to={`/jobs/${application.job_id}`} className="btn btn--secondary">
                          View job
                        </Link>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <Pagination
            page={results.page}
            pageSize={results.page_size}
            total={results.total}
            onPageChange={setPage}
          />
        </section>
      ) : null}
    </div>
  );
}
