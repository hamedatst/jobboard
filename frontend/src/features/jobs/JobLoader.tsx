import type { ReactNode } from 'react';
import { useParams } from 'react-router';

import { ApiError, errorMessage } from '../../api/httpClient';
import { fetchJob } from '../../api/jobsApi';
import { Button } from '../../components/ui/Button';
import { PageLoading } from '../../components/ui/PageLoading';
import { PageMessage } from '../../components/ui/PageMessage';
import { AlertTriangleIcon } from '../../components/ui/icons';
import type { Job } from '../../types/jobs';
import { focusMainContent } from '../../utils/focus';
import { useAuthorizedResource } from '../auth/useAuthorizedResource';
import { JobUnavailable } from './JobUnavailable';
import { parseJobId } from './jobNavigation';

interface JobLoaderProps {
  /** Renders the page once the job has loaded. */
  children: (job: Job) => ReactNode;
}

/**
 * Loads the job named by the `:jobId` route parameter for a page about it, and shows the
 * page's loading and error states. Unknown jobs (and closed jobs of other employers, which
 * the API reports as unknown) show "This job isn’t available".
 */
export function JobLoader({ children }: JobLoaderProps) {
  const id = parseJobId(useParams().jobId);
  // Keyed by job, so the loaded data and the page's own state start afresh for another job.
  return id === null ? (
    <JobUnavailable />
  ) : (
    <LoadedJob key={id} id={id}>
      {children}
    </LoadedJob>
  );
}

function LoadedJob({ id, children }: JobLoaderProps & { id: number }) {
  // Signed-in employers send their token so they can also open their own closed jobs.
  const { state, retry } = useAuthorizedResource(`job|${id}`, (context) => fetchJob(id, context));

  switch (state.status) {
    case 'loading':
      return <PageLoading documentTitle="Loading job" label="Loading job…" />;
    case 'error':
      if (state.error instanceof ApiError && state.error.status === 404) {
        return <JobUnavailable />;
      }
      return (
        <PageMessage
          documentTitle="Job unavailable"
          icon={<AlertTriangleIcon />}
          title="We couldn’t load this job"
          description={errorMessage(state.error)}
          action={
            <Button
              onClick={() => {
                focusMainContent();
                retry();
              }}
            >
              Try again
            </Button>
          }
        />
      );
    case 'success':
      return children(state.data);
  }
}
