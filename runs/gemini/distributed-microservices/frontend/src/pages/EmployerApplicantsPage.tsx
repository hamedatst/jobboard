import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchJobApplicants, updateApplicationStatus } from '../api/applications';
import { ApiError } from '../api/client';
import { fetchJobDetails } from '../api/jobs';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ExternalLinkIcon } from '../components/ui/Icons';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type EmployerApplicationListResponse,
} from '../types/applications';
import type { Job } from '../types/jobs';
import { formatShortDate } from '../utils/format';
import { applicationStatusBadge, jobStatusBadge } from '../utils/status';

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  usePageTitle(job ? `Applicants — ${job.title}` : 'Job Applicants');

  const loadData = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      if (!token || !jobId) {
        return;
      }
      setIsLoading(true);
      setLoadError(null);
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
        setLoadError(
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
    setActionError(null);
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
      setActionError(
        error instanceof ApiError
          ? error.message
          : 'Unable to update application status right now. Please try again.',
      );
    } finally {
      setUpdatingId(null);
    }
  }

  const jobBadge = job ? jobStatusBadge(job.status) : null;

  return (
    <div className="page-stack">
      <nav aria-label="Breadcrumb">
        <Link to="/employer/jobs" className="back-link">
          ← Back to Manage Job Postings
        </Link>
      </nav>

      <PageHeader
        headingId="applicants-heading"
        title={job ? `Applicants — ${job.title}` : 'Job Applicants'}
        subtitle={
          job
            ? `${job.company_name} · ${job.location} (${job.status})`
            : 'Review submitted applications and update candidate review statuses.'
        }
        actions={
          job && jobBadge ? (
            <>
              <Badge variant={jobBadge.variant} label={jobBadge.label} />
              <Link to={`/employer/jobs/${job.id}/edit`} className="btn btn--secondary">
                Edit job
              </Link>
            </>
          ) : undefined
        }
      />

      {statusFeedback ? <Alert variant="success">{statusFeedback}</Alert> : null}

      {actionError ? (
        <Alert variant="error" title="Could not update application status">
          {actionError}
        </Alert>
      ) : null}

      {isLoading ? (
        <Card>
          <Spinner label="Loading applicants…" />
        </Card>
      ) : null}

      {!isLoading && loadError ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Could not load applicants">
              {loadError}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadData(page)}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && !loadError && results ? (
        <section aria-label="Applicants list" className="page-stack">
          <div className="results-bar">
            <p className="results-bar__count" role="status" aria-live="polite">
              {results.total} {results.total === 1 ? 'applicant' : 'applicants'}
            </p>
            <span className="results-bar__sort">Sorted newest first</span>
          </div>

          {results.items.length === 0 ? (
            <EmptyState
              title="No applicants yet"
              description="Candidates who apply for this job posting will appear here for review."
            />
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
                            className="external-link"
                          >
                            <span>Open résumé link</span>
                            <ExternalLinkIcon />
                            <span className="sr-only"> (opens in new tab)</span>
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
