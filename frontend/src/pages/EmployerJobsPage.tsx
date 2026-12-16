import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { fetchEmployerJobs, updateJob } from '../api/jobs';
import { JobCard } from '../components/jobs/JobCard';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import type { JobListResponse } from '../types/jobs';

interface EmployerLocationState {
  statusMessage?: string;
}

const DEFAULT_PAGE_SIZE = 10;

export function EmployerJobsPage() {
  const { token } = useAuth();
  const location = useLocation();
  const state = (location.state as EmployerLocationState | null) ?? null;

  const [page, setPage] = useState<number>(1);
  const [results, setResults] = useState<JobListResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(state?.statusMessage ?? null);
  const [closingJobId, setClosingJobId] = useState<string | null>(null);

  const loadEmployerJobs = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      if (!token) {
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await fetchEmployerJobs(token, targetPage, DEFAULT_PAGE_SIZE, signal);
        setResults(data);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setResults(null);
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Unable to load your job postings right now. Please try again.',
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
    void loadEmployerJobs(page, controller.signal);
    return () => controller.abort();
  }, [loadEmployerJobs, page]);

  async function handleCloseJob(jobId: string, jobTitle: string) {
    if (!token) {
      return;
    }
    setClosingJobId(jobId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await updateJob(token, jobId, { status: 'Closed' });
      setResults((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
            }
          : prev,
      );
      setStatusMessage(`"${jobTitle}" has been closed and removed from public search results.`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Unable to close this job posting right now. Please try again.',
      );
    } finally {
      setClosingJobId(null);
    }
  }

  return (
    <div className="page-stack">
      <section className="hero hero--row" aria-labelledby="employer-jobs-heading">
        <div>
          <h1 id="employer-jobs-heading" className="hero__title">
            Manage Job Postings
          </h1>
          <p className="hero__subtitle">
            View, edit, and close your published and closed job opportunities.
          </p>
        </div>

        <div>
          <Link to="/employer/jobs/new" className="btn btn--primary">
            Post a Job
          </Link>
        </div>
      </section>

      {statusMessage ? <Alert variant="success">{statusMessage}</Alert> : null}

      {isLoading ? (
        <Card>
          <Spinner label="Loading your job postings…" />
        </Card>
      ) : null}

      {!isLoading && errorMessage ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Could not load employer jobs">
              {errorMessage}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadEmployerJobs(page)}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && !errorMessage && results ? (
        <section aria-label="Employer job postings" className="page-stack">
          <div className="results-bar">
            <p className="results-bar__count" role="status" aria-live="polite">
              {results.total} {results.total === 1 ? 'job posting' : 'job postings'} (including
              closed)
            </p>
            <span className="results-bar__sort">Sorted newest first</span>
          </div>

          {results.items.length === 0 ? (
            <Card>
              <div className="empty-state">
                <h2 className="section-title">No job postings yet</h2>
                <p className="empty-state__desc">
                  Publish your first role so candidates can discover and apply to it.
                </p>
                <Link to="/employer/jobs/new" className="btn btn--primary">
                  Post your first job
                </Link>
              </div>
            </Card>
          ) : (
            <div className="job-list">
              {results.items.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  showStatus
                  actions={
                    <>
                      <Link
                        to={`/employer/jobs/${job.id}/applications`}
                        className="btn btn--primary"
                      >
                        Applicants
                      </Link>
                      <Link to={`/jobs/${job.id}`} className="btn btn--secondary">
                        View
                      </Link>
                      <Link to={`/employer/jobs/${job.id}/edit`} className="btn btn--secondary">
                        Edit
                      </Link>
                      {job.status === 'Published' ? (
                        <Button
                          variant="secondary"
                          onClick={() => void handleCloseJob(job.id, job.title)}
                          disabled={closingJobId === job.id}
                        >
                          {closingJobId === job.id ? 'Closing…' : 'Close job'}
                        </Button>
                      ) : null}
                    </>
                  }
                />
              ))}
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
