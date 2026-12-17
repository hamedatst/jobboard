import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { fetchEmployerJobs, updateJob } from '../api/jobs';
import { JobCard } from '../components/jobs/JobCard';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import type { JobListResponse } from '../types/jobs';

interface EmployerLocationState {
  statusMessage?: string;
}

const DEFAULT_PAGE_SIZE = 10;

export function EmployerJobsPage() {
  usePageTitle('Manage Job Postings');
  const { token } = useAuth();
  const location = useLocation();
  const state = (location.state as EmployerLocationState | null) ?? null;

  const [page, setPage] = useState<number>(1);
  const [results, setResults] = useState<JobListResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(state?.statusMessage ?? null);
  const [closingJobId, setClosingJobId] = useState<string | null>(null);

  const loadEmployerJobs = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      if (!token) {
        return;
      }
      setIsLoading(true);
      setLoadError(null);
      try {
        const data = await fetchEmployerJobs(token, targetPage, DEFAULT_PAGE_SIZE, signal);
        setResults(data);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setResults(null);
        setLoadError(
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
    setActionError(null);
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
      setActionError(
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
      <PageHeader
        headingId="employer-jobs-heading"
        title="Manage Job Postings"
        subtitle="View, edit, and close your published and closed job opportunities."
        actions={
          <Link to="/employer/jobs/new" className="btn btn--primary">
            Post a Job
          </Link>
        }
      />

      {statusMessage ? <Alert variant="success">{statusMessage}</Alert> : null}

      {actionError ? (
        <Alert variant="error" title="Action could not be completed">
          {actionError}
        </Alert>
      ) : null}

      {isLoading ? (
        <Card>
          <Spinner label="Loading your job postings…" />
        </Card>
      ) : null}

      {!isLoading && loadError ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Could not load employer jobs">
              {loadError}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadEmployerJobs(page)}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && !loadError && results ? (
        <section aria-label="Employer job postings" className="page-stack">
          <div className="results-bar">
            <p className="results-bar__count" role="status" aria-live="polite">
              {results.total} {results.total === 1 ? 'job posting' : 'job postings'} (including
              closed)
            </p>
            <span className="results-bar__sort">Sorted newest first</span>
          </div>

          {results.items.length === 0 ? (
            <EmptyState
              title="No job postings yet"
              description="Publish your first role so candidates can discover and apply to it."
              action={
                <Link to="/employer/jobs/new" className="btn btn--primary">
                  Post your first job
                </Link>
              }
            />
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
                          variant="danger"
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
