import { Navigate, useParams, useSearchParams } from 'react-router';

import { fetchJobApplicants } from '../../api/applications';
import { ApiError, errorMessage, hasStatus } from '../../api/client';
import { fetchJob } from '../../api/jobs';
import { NOT_APPLICATIONS_OWNER_MESSAGE } from '../../applications/messages';
import { jobApplicantsPagePath, jobApplicantsPath } from '../../applications/paths';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { LoadingState } from '../../components/feedback/LoadingState';
import { PageMessage } from '../../components/feedback/PageMessage';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useApiResource, type ResourceState } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { JOB_NOT_FOUND_MESSAGE, JOB_NOT_FOUND_TITLE } from '../../jobs/messages';
import { EMPLOYER_JOBS_PATH, parseJobId } from '../../jobs/paths';
import { pathWithQuery, readPageParam } from '../../navigation/pageParam';
import type { Job } from '../../types/job';
import { JobApplicantsView } from './JobApplicantsView';

function failedWith(state: ResourceState<unknown>, status: number): boolean {
  return state.status === 'error' && hasStatus(state.error, status);
}

function documentTitle(jobId: number | null, state: ResourceState<Job>): string {
  if (jobId === null || failedWith(state, 404)) {
    return JOB_NOT_FOUND_TITLE;
  }
  return state.status === 'success' ? `Applicants for ${state.data.title}` : 'Applicants';
}

function backToMyJobs() {
  return <ButtonLink to={EMPLOYER_JOBS_PATH}>Go to my jobs</ButtonLink>;
}

/**
 * The applicants list of an employer's job. The job and its applicants load
 * together; the API decides whether the job exists (404) and whether the
 * signed-in employer owns it (403).
 */
export function JobApplicantsPage() {
  const jobId = parseJobId(useParams().jobId);
  const [searchParams] = useSearchParams();
  const page = readPageParam(searchParams);
  const { user, authorized } = useAuthorizedRequest();
  const jobKey = user && jobId !== null ? `${String(user.id)}:${String(jobId)}` : null;

  const job = useApiResource(jobKey, (signal) =>
    jobId === null
      ? Promise.reject(new ApiError(404, JOB_NOT_FOUND_MESSAGE))
      : authorized((accessToken) => fetchJob(jobId, { accessToken, signal })),
  );
  const applicants = useApiResource(jobKey && `${jobKey}:${String(page)}`, (signal) =>
    jobId === null
      ? Promise.reject(new ApiError(404, JOB_NOT_FOUND_MESSAGE))
      : authorized((accessToken) => fetchJobApplicants(jobId, page, accessToken, signal)),
  );
  useDocumentTitle(documentTitle(jobId, job.state));

  if (jobId === null || failedWith(job.state, 404) || failedWith(applicants.state, 404)) {
    return (
      <PageMessage
        title={JOB_NOT_FOUND_TITLE}
        description={JOB_NOT_FOUND_MESSAGE}
        action={backToMyJobs()}
      />
    );
  }
  const canonicalPath = jobApplicantsPagePath(jobId, page);
  if (pathWithQuery(jobApplicantsPath(jobId), searchParams) !== canonicalPath) {
    return <Navigate to={canonicalPath} replace />;
  }
  const isOtherEmployersJob =
    job.state.status === 'success' && job.state.data.employerId !== user?.id;
  if (isOtherEmployersJob || failedWith(applicants.state, 403)) {
    return (
      <PageMessage
        title="Access denied"
        description={NOT_APPLICATIONS_OWNER_MESSAGE}
        action={backToMyJobs()}
      />
    );
  }
  if (job.state.status === 'loading') {
    return <LoadingState label="Loading applicants…" />;
  }
  if (job.state.status === 'error') {
    return (
      <PageMessage
        title="We could not load this job"
        description={errorMessage(job.state.error)}
        action={<Button onClick={job.reload}>Try again</Button>}
      />
    );
  }
  return <JobApplicantsView job={job.state.data} applicants={applicants} page={page} />;
}
