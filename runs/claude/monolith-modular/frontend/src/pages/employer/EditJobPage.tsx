import { useNavigate, useParams } from 'react-router';

import { ApiError, errorMessage, hasStatus } from '../../api/client';
import { fetchJob, updateJob } from '../../api/jobs';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { LoadingState } from '../../components/feedback/LoadingState';
import { PageMessage } from '../../components/feedback/PageMessage';
import { JobForm } from '../../components/jobs/JobForm';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useApiResource, type ResourceState } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  JOB_NOT_FOUND_MESSAGE,
  JOB_NOT_FOUND_TITLE,
  NOT_JOB_OWNER_MESSAGE,
  jobSavedNotice,
  jobUnchangedNotice,
} from '../../jobs/messages';
import { EMPLOYER_JOBS_PATH, parseJobId } from '../../jobs/paths';
import { jobChanges, jobFormValues, type JobFormValues } from '../../jobs/validation';
import type { AppLocationState } from '../../navigation/locationState';
import type { Job } from '../../types/job';
import { JobFormPage } from './JobFormPage';

function documentTitle(id: number | null, state: ResourceState<Job>): string {
  if (id === null || (state.status === 'error' && hasStatus(state.error, 404))) {
    return JOB_NOT_FOUND_TITLE;
  }
  return state.status === 'success' ? `Edit “${state.data.title}”` : 'Edit job';
}

/**
 * Form to edit, close or reopen one of the employer's jobs. Only the changed
 * fields are sent. The backend checks ownership; the page explains it early.
 */
export function EditJobPage() {
  const id = parseJobId(useParams().jobId);
  const navigate = useNavigate();
  const { user, authorized } = useAuthorizedRequest();
  const job = useApiResource(id === null ? null : String(id), (signal) =>
    authorized((accessToken) =>
      id === null
        ? Promise.reject(new ApiError(404, JOB_NOT_FOUND_MESSAGE))
        : fetchJob(id, { accessToken, signal }),
    ),
  );
  const { state } = job;
  useDocumentTitle(documentTitle(id, state));

  if (id === null || (state.status === 'error' && hasStatus(state.error, 404))) {
    return (
      <PageMessage
        title={JOB_NOT_FOUND_TITLE}
        description={JOB_NOT_FOUND_MESSAGE}
        action={<ButtonLink to={EMPLOYER_JOBS_PATH}>Go to my jobs</ButtonLink>}
      />
    );
  }
  if (state.status === 'loading') {
    return <LoadingState label="Loading the job…" />;
  }
  if (state.status === 'error') {
    return (
      <PageMessage
        title="We could not load this job"
        description={errorMessage(state.error)}
        action={<Button onClick={job.reload}>Try again</Button>}
      />
    );
  }

  const current = state.data;
  if (current.employerId !== user?.id) {
    return (
      <PageMessage
        title="This is not your job posting"
        description={NOT_JOB_OWNER_MESSAGE}
        action={<ButtonLink to={EMPLOYER_JOBS_PATH}>Go to my jobs</ButtonLink>}
      />
    );
  }

  async function save(values: JobFormValues) {
    const changes = jobChanges(current, values);
    let notice = jobUnchangedNotice(current.title);
    if (Object.keys(changes).length > 0) {
      const updated = await authorized((accessToken) =>
        updateJob(current.id, changes, accessToken),
      );
      notice = jobSavedNotice(updated.title);
    }
    const nextState: AppLocationState = { notice };
    await navigate(EMPLOYER_JOBS_PATH, { state: nextState });
  }

  return (
    <JobFormPage
      title="Edit job"
      description="Update the posting, or change its status to close or reopen it. Closed jobs are hidden from the public job search."
    >
      <JobForm
        key={current.id}
        initialValues={jobFormValues(current)}
        withStatus
        submitLabel="Save changes"
        submittingLabel="Saving…"
        cancelPath={EMPLOYER_JOBS_PATH}
        onSubmit={save}
      />
    </JobFormPage>
  );
}
