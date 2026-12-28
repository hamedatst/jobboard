import { useParams } from 'react-router';

import { ApiError, errorMessage, hasStatus } from '../../api/client';
import { fetchJob } from '../../api/jobs';
import { useAuth } from '../../auth/useAuth';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { LoadingState } from '../../components/feedback/LoadingState';
import { PageMessage } from '../../components/feedback/PageMessage';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useApiResource, type ResourceState } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { JOB_NOT_FOUND_MESSAGE, JOB_NOT_FOUND_TITLE } from '../../jobs/messages';
import { parseJobId } from '../../jobs/paths';
import { JOB_SEARCH_PATH } from '../../jobs/searchParams';
import type { Job } from '../../types/job';
import { JobDetailsView } from './JobDetailsView';

function JobNotFound() {
  return (
    <PageMessage
      title={JOB_NOT_FOUND_TITLE}
      description={JOB_NOT_FOUND_MESSAGE}
      action={<ButtonLink to={JOB_SEARCH_PATH}>Browse open jobs</ButtonLink>}
    />
  );
}

function documentTitle(id: number | null, state: ResourceState<Job>): string {
  if (id === null || (state.status === 'error' && hasStatus(state.error, 404))) {
    return JOB_NOT_FOUND_TITLE;
  }
  return state.status === 'success' ? state.data.title : 'Job details';
}

/**
 * The complete description of a job. Published jobs are public; a closed job
 * is shown only to its employer (the API answers 404 to anyone else).
 */
export function JobDetailsPage() {
  const id = parseJobId(useParams().jobId);
  const { state: session } = useAuth();
  const { user, authorized } = useAuthorizedRequest();

  // Wait for a stored session, so that an employer sees their closed job.
  const viewer = session.status === 'restoring' ? null : (user?.id ?? 'guest');
  const key = id === null || viewer === null ? null : `${String(id)}:${String(viewer)}`;
  const job = useApiResource(key, (signal) => {
    if (id === null) {
      return Promise.reject(new ApiError(404, JOB_NOT_FOUND_MESSAGE));
    }
    return user
      ? authorized((accessToken) => fetchJob(id, { accessToken, signal }))
      : fetchJob(id, { signal });
  });
  const { state } = job;
  useDocumentTitle(documentTitle(id, state));

  if (id === null) {
    return <JobNotFound />;
  }
  if (state.status === 'loading') {
    return <LoadingState label="Loading job details…" />;
  }
  if (state.status === 'error') {
    if (hasStatus(state.error, 404)) {
      return <JobNotFound />;
    }
    return (
      <PageMessage
        title="We could not load this job"
        description={errorMessage(state.error)}
        action={<Button onClick={job.reload}>Try again</Button>}
      />
    );
  }
  return <JobDetailsView job={state.data} isOwner={user?.id === state.data.employerId} />;
}
