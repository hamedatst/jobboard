import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchJobApplicants, updateApplicationStatus } from '../api/applications';
import { ApiError } from '../api/client';
import { fetchJobDetails } from '../api/jobs';
import { formatShortDate } from '../components/jobs/JobCard';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type EmployerApplicationListResponse,
} from '../types/applications';
import type { Job } from '../types/jobs';
import { applicationStatusBadge } from './CandidateApplicationsPage';

const DEFAULT_PAGE_SIZE = 10;

export function EmployerApplicantsPage() {
  const { id: jobId } = useParams<{ id: string }>();
  const { token } = useAuth();

  const [page, setPage] = useState(1);
  const [job, setJob] = useState<Job | null>(null);
  const [results, setResults] = useState<EmployerApplicationListResponse | null>(null);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, ApplicationStatus>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const loadData = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      if (!token || !jobId) {
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const [applicantsData, jobData] = await Promise.all([
          fetchJobApplicants(token, jobId, targetPage, DEFAULT_PAGE_SIZE, signal),
          fetchJobDetails(jobId, token, signal).catch(() => null),
        ]);
        setResults(applicantsData);
        setJob(jobData);
        const initialDrafts: Record<string, ApplicationStatus> = {};
        for (const item of applicantsData.items) {
          initialDrafts[item.id] = item.status;
        }
        setDraftStatuses(initialDrafts);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setResults(null);
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Unable to load applicants for this job right now. Please try again.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [jobId, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [loadData, page]);

  async function handleStatusSave(applicationId: string, applicantEmail: string) {
    if (!token) {
      return;
    }
    const nextStatus = draftStatuses[applicationId];
    if (!nextStatus) {
      return;
    }
    setUpdatingId(applicationId);
    setErrorMessage(null);
    setStatusFeedback(null);
    try {
      const updated = await updateApplicationStatus(token, applicationId, nextStatus);
      setResults((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
            }
          : prev,
      );
      setStatusFeedback(`Updated ${applicantEmail}’s application status to ${updated.status}.`);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Unable to update application status right now. Please try again.',
      );
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="page-stack">
      <nav aria-label="Breadcrumb">
        <Link to="/employer/jobs" className="back-link">
          ← Back to Manage Job Postings
        </Link>
      </nav>

      <section className="hero hero--row" aria-labelledby="applicants-heading">
        <div>
          <h1 id="applicants-heading" className="hero__title">
            {job ? `Applicants — ${job.title}` : 'Job Applicants'}
          </h1>
          <p className="hero__subtitle">
            {job
              ? `${job.company_name} · ${job.location} (${job.status})`
              : 'Review submitted applications and update candidate review statuses.'}
          </p>
        </div>

        {job ? (
          <div className="job-card__actions">
            <Badge
              variant={job.status === 'Published' ? 'success' : 'neutral'}
              label={job.status}
            />
            <Link to={`/employer/jobs/${job.id}/edit`} className="btn btn--secondary">
              Edit job
            </Link>
          </div>
        ) : null}
      </section>

      {statusFeedback ? <Alert variant="success">{statusFeedback}</Alert> : null}

      {isLoading ? (
        <Card>
          <Spinner label="Loading applicants…" />
        </Card>
      ) : null}

      {!isLoading && errorMessage ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Could not load applicants">
              {errorMessage}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadData(page)}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && !errorMessage && results ? (
        <section aria-label="Applicants list" className="page-stack">
          <div className="results-bar">
            <p className="results-bar__count" role="status" aria-live="polite">
              {results.total} {results.total === 1 ? 'applicant' : 'applicants'}
            </p>
            <span className="results-bar__sort">Sorted newest first</span>
          </div>

          {results.items.length === 0 ? (
            <Card>
              <div className="empty-state">
                <h2 className="section-title">No applicants yet</h2>
                <p className="empty-state__desc">
                  Candidates who apply for this job posting will appear here for review.
                </p>
              </div>
            </Card>
          ) : (
            <div className="job-list">
              {results.items.map((application) => {
                const badge = applicationStatusBadge(application.status);
                const selectedStatus = draftStatuses[application.id] ?? application.status;
                const selectId = `status-select-${application.id}`;
                return (
                  <article key={application.id} className="card job-card">
                    <div className="job-card__header">
                      <div className="job-card__heading">
                        <h2 className="job-card__title">{application.candidate_email}</h2>
                        <p className="job-card__company">
                          Applied{' '}
                          <time dateTime={application.created_at}>
                            {formatShortDate(application.created_at)}
                          </time>
                        </p>
                      </div>

                      <div className="job-card__badges">
                        <Badge variant={badge.variant} label={badge.label} />
                      </div>
                    </div>

                    <div>
                      <h3 className="applicant-subhead">Cover letter</h3>
                      <p className="application-cover-letter">{application.cover_letter}</p>
                    </div>

                    <div className="job-card__footer">
                      <span className="job-card__date">
                        {application.resume_url ? (
                          <a
                            href={application.resume_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open résumé link
                          </a>
                        ) : (
                          'No résumé link provided'
                        )}
                      </span>

                      <div className="status-control-row">
                        <label htmlFor={selectId} className="sr-only">
                          Status for {application.candidate_email}
                        </label>
                        <select
                          id={selectId}
                          className="form-input status-select"
                          value={selectedStatus}
                          onChange={(event) =>
                            setDraftStatuses((prev) => ({
                              ...prev,
                              [application.id]: event.target.value as ApplicationStatus,
                            }))
                          }
                        >
                          {APPLICATION_STATUSES.map((statusOption) => (
                            <option key={statusOption} value={statusOption}>
                              {statusOption}
                            </option>
                          ))}
                        </select>
                        <Button
                          variant="primary"
                          onClick={() =>
                            void handleStatusSave(application.id, application.candidate_email)
                          }
                          disabled={
                            updatingId === application.id || selectedStatus === application.status
                          }
                        >
                          {updatingId === application.id ? 'Updating…' : 'Update status'}
                        </Button>
                      </div>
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
