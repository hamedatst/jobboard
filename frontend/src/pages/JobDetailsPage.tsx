import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { fetchJobDetails } from '../api/jobs';
import { ApplyForm } from '../components/applications/ApplyForm';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import type { Job } from '../types/jobs';
import { formatShortDate } from '../utils/format';
import { resolveBackToListingsUrl } from '../utils/navigation';
import { jobStatusBadge } from '../utils/status';

interface JobDetailsLocationState {
  returnTo?: string;
}

export function JobDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const routeState = (location.state as JobDetailsLocationState | null) ?? null;
  const backToListingsUrl = resolveBackToListingsUrl(routeState?.returnTo);
  const { user, token } = useAuth();

  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  usePageTitle(job ? job.title : 'Job Details');

  const loadJob = useCallback(
    async (signal?: AbortSignal) => {
      if (!id) {
        setNotFound(true);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setNotFound(false);
      setErrorMessage(null);
      try {
        const data = await fetchJobDetails(id, token, signal);
        setJob(data);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setJob(null);
        if (error instanceof ApiError && error.status === 404) {
          setNotFound(true);
        } else {
          setErrorMessage(
            error instanceof ApiError
              ? error.message
              : 'Unable to load job details right now. Please try again.',
          );
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [id, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadJob(controller.signal);
    return () => controller.abort();
  }, [loadJob]);

  const isOwner = Boolean(job && user && user.role === 'Employer' && user.id === job.employer_id);
  const statusBadge = job ? jobStatusBadge(job.status) : null;

  return (
    <div className="page-stack">
      <nav aria-label="Breadcrumb">
        <Link to={backToListingsUrl} className="back-link">
          ← Back to job listings
        </Link>
      </nav>

      {isLoading ? (
        <Card>
          <Spinner label="Loading job details…" />
        </Card>
      ) : null}

      {!isLoading && notFound ? (
        <EmptyState
          headingLevel="h1"
          title="Job posting not found"
          description="The requested job posting does not exist or is no longer available publicly."
          action={
            <Link to={backToListingsUrl} className="btn btn--primary">
              Browse published jobs
            </Link>
          }
        />
      ) : null}

      {!isLoading && errorMessage ? (
        <Card>
          <div className="form-stack">
            <Alert variant="error" title="Unable to load job details">
              {errorMessage}
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => void loadJob()}>
                Retry
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {!isLoading && job && statusBadge ? (
        <Card>
          <div className="job-detail-header">
            <div className="job-detail-header__main">
              <h1 className="hero__title">{job.title}</h1>
              <p className="job-detail-company">
                {job.company_name} · {job.location}
              </p>
              <div className="job-card__badges job-detail-badges">
                <Badge variant={statusBadge.variant} label={statusBadge.label} />
                <Badge variant="neutral" label={job.work_mode} />
                <Badge variant="neutral" label={job.employment_type} />
              </div>
            </div>

            {isOwner ? (
              <div className="job-detail-header__actions">
                <Link
                  to={`/employer/jobs/${job.id}/applications`}
                  className="btn btn--primary"
                >
                  View applicants
                </Link>
                <Link to={`/employer/jobs/${job.id}/edit`} className="btn btn--secondary">
                  Edit job
                </Link>
              </div>
            ) : null}
          </div>

          {job.status === 'Closed' ? (
            <div className="section-block--lg">
              <Alert variant="warning" title="This position is closed">
                This job posting is no longer listed in public search results and is not accepting
                new applications.
              </Alert>
            </div>
          ) : null}

          <dl className="detail-list section-block--lg">
            <div className="detail-item">
              <dt>Location</dt>
              <dd>{job.location}</dd>
            </div>
            <div className="detail-item">
              <dt>Work mode</dt>
              <dd>{job.work_mode}</dd>
            </div>
            <div className="detail-item">
              <dt>Employment type</dt>
              <dd>{job.employment_type}</dd>
            </div>
            <div className="detail-item">
              <dt>Published</dt>
              <dd>
                <time dateTime={job.created_at}>{formatShortDate(job.created_at)}</time>
              </dd>
            </div>
          </dl>

          <section aria-labelledby="job-description-heading" className="job-description-section">
            <h2 id="job-description-heading" className="section-title">
              Job Description
            </h2>
            <p className="job-description-body">{job.description}</p>
          </section>
        </Card>
      ) : null}

      {!isLoading && job && job.status === 'Published' ? (
        user?.role === 'Candidate' && token ? (
          <ApplyForm jobId={job.id} jobTitle={job.title} token={token} />
        ) : !user ? (
          <Card>
            <div className="empty-state">
              <h2 className="section-title">Interested in this position?</h2>
              <p className="empty-state__desc">
                Sign in with a Candidate account to submit your application and track its review
                status.
              </p>
              <div className="filter-actions">
                <Link
                  to="/login"
                  state={{ from: `/jobs/${job.id}`, returnTo: backToListingsUrl }}
                  className="btn btn--primary"
                >
                  Sign in to apply
                </Link>
                <Link
                  to="/register"
                  state={{ from: `/jobs/${job.id}`, returnTo: backToListingsUrl }}
                  className="btn btn--secondary"
                >
                  Create Candidate account
                </Link>
              </div>
            </div>
          </Card>
        ) : null
      ) : null}
    </div>
  );
}
