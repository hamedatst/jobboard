import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';

import { ApiError, errorMessage } from '../api/httpClient';
import { fetchJob, updateJob } from '../api/jobsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { BackLink } from '../components/ui/BackLink';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingIndicator } from '../components/ui/LoadingIndicator';
import { RetryAlert } from '../components/ui/RetryAlert';
import { AlertTriangleIcon } from '../components/ui/icons';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useAuth } from '../features/auth/useAuth';
import { JobForm } from '../features/jobs/JobForm';
import { JobUnavailable } from '../features/jobs/JobUnavailable';
import {
  EMPLOYER_JOBS_PATH,
  type JobNavigationState,
  parseJobId,
} from '../features/jobs/jobNavigation';
import { type JobDraft, draftFromJob, jobDetailsFromDraft } from '../features/jobs/jobValidation';
import { useResource } from '../hooks/useResource';
import type { Job } from '../types/jobs';
import { focusMainContent } from '../utils/focus';
import { pageTitle } from '../utils/pageTitle';
import styles from './JobFormPage.module.css';

/** Form for changing one of the employer's own jobs, including its status. */
export function EditJobPage() {
  const id = parseJobId(useParams().jobId);
  return id === null ? <JobUnavailable /> : <EditJobLoader key={id} id={id} />;
}

function EditJobLoader({ id }: { id: number }) {
  const { user } = useAuth();
  const { accessToken, handleAuthError } = useAccessToken();
  const { state, retry } = useResource(
    `${id}|${accessToken ?? ''}`,
    (signal) => fetchJob(id, { accessToken, signal }),
    { onError: handleAuthError },
  );

  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label="Loading job…" />;
    case 'error':
      if (state.error instanceof ApiError && state.error.status === 404) {
        return <JobUnavailable />;
      }
      return (
        <EditJobLayout>
          <RetryAlert
            title="We couldn’t load this job"
            message={errorMessage(state.error)}
            onRetry={() => {
              focusMainContent();
              retry();
            }}
          />
        </EditJobLayout>
      );
    case 'success':
      // The API enforces ownership on every change; this avoids offering a form that
      // could only fail.
      return state.data.employerId === user?.id ? <EditJobForm job={state.data} /> : <NotYourJob />;
  }
}

function EditJobForm({ job }: { job: Job }) {
  const navigate = useNavigate();
  const { accessToken, handleAuthError } = useAccessToken();

  async function save(draft: JobDraft) {
    try {
      const changes = { ...jobDetailsFromDraft(draft), status: draft.status };
      const updated = await updateJob(job.id, changes, accessToken);
      const state: JobNavigationState = { notice: { kind: 'updated', title: updated.title } };
      void navigate(EMPLOYER_JOBS_PATH, { state });
    } catch (error) {
      handleAuthError(error);
      throw error;
    }
  }

  return (
    <EditJobLayout description={`Changes to “${job.title}” are visible as soon as you save them.`}>
      <JobForm
        initialDraft={draftFromJob(job)}
        includeStatus
        submitLabel="Save changes"
        submittingLabel="Saving…"
        cancelTo={EMPLOYER_JOBS_PATH}
        onSubmit={save}
      />
    </EditJobLayout>
  );
}

function EditJobLayout({ description, children }: { description?: string; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <title>{pageTitle('Edit job')}</title>
      <PageHeader
        back={<BackLink to={EMPLOYER_JOBS_PATH}>Back to your jobs</BackLink>}
        title="Edit job"
        description={description}
      />
      {children}
    </div>
  );
}

function NotYourJob() {
  return (
    <>
      <title>{pageTitle('Access denied')}</title>
      <EmptyState
        headingLevel="h1"
        icon={<AlertTriangleIcon />}
        title="You can’t edit this job"
        description="Only the employer who posted a job can change it."
        action={<ButtonLink to={EMPLOYER_JOBS_PATH}>Go to your jobs</ButtonLink>}
      />
    </>
  );
}
