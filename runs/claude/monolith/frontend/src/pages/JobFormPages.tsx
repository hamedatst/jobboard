import { useNavigate, useParams } from 'react-router';
import { createJob, fetchJob, updateJob } from '../api/jobs';
import { PageLoadFailure } from '../components/feedback/LoadFailure';
import { PageLoading } from '../components/feedback/PageLoading';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { PageMessage } from '../components/ui/PageMessage';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { useSessionData } from '../features/auth/useSessionData';
import { describeJobRequestFailure } from '../features/jobs/jobErrors';
import { JobForm } from '../features/jobs/JobForm';
import type { EmployerJobsState } from '../features/jobs/jobNavigationState';
import { parseJobId } from '../features/jobs/jobSearchParams';
import { EMPTY_JOB_FORM, type JobFormValues } from '../features/jobs/jobValidation';
import { JobNotFound } from '../features/jobs/JobNotFound';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { isNotFound } from '../lib/requestErrors';
import type { Job } from '../types/jobs';
import styles from './JobFormPages.module.css';

function toFormValues(job: Job): JobFormValues {
  return {
    title: job.title,
    companyName: job.companyName,
    location: job.location,
    workMode: job.workMode,
    employmentType: job.employmentType,
    description: job.description,
  };
}

/** Create job form. The job is published as soon as it is saved. */
export function NewJobPage() {
  useDocumentTitle('Post a job');
  const session = useSession();
  const navigate = useNavigate();
  if (session === null) {
    return null;
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Post a job"
        description="The job is published as soon as you save it and appears in public job search."
      />
      <Card>
        <JobForm
          initialValues={EMPTY_JOB_FORM}
          submitLabel="Publish job"
          submittingLabel="Publishing…"
          save={async (input) => {
            const job = await createJob(session.accessToken, input);
            const state: EmployerJobsState = { notice: { kind: 'created', jobTitle: job.title } };
            await navigate('/employer/jobs', { state });
          }}
        />
      </Card>
    </div>
  );
}

function NotYourJobToEdit() {
  useDocumentTitle('Editing not available');
  return (
    <PageMessage
      eyebrow="Not available"
      title="You can only edit your own jobs"
      description="This job was posted by another employer."
      actions={<ButtonLink to="/employer/jobs">Go to my jobs</ButtonLink>}
    />
  );
}

function EditJobForm({ job, session }: { job: Job; session: ActiveSession }) {
  useDocumentTitle('Edit job');
  const navigate = useNavigate();

  return (
    <div className={styles.page}>
      <PageHeader title="Edit job" description={`Update the details of “${job.title}”.`} />
      {job.status === 'Closed' ? (
        <Alert tone="info" title="This job is closed">
          <p>Saving changes does not reopen it. You can reopen it from your jobs list.</p>
        </Alert>
      ) : null}
      <Card>
        <JobForm
          initialValues={toFormValues(job)}
          submitLabel="Save changes"
          submittingLabel="Saving…"
          save={async (input) => {
            const updated = await updateJob(session.accessToken, job.id, input);
            const nextState: EmployerJobsState = {
              notice: { kind: 'updated', jobTitle: updated.title },
            };
            await navigate('/employer/jobs', { state: nextState });
          }}
        />
      </Card>
    </div>
  );
}

/**
 * Loads the job to edit. Each outcome (loading, not found, failure, someone else's job, the
 * form) sets its own document title, so the title always matches what is shown.
 */
function EditJob({ jobId, session }: { jobId: number; session: ActiveSession }) {
  const { state, retry, sessionEnded } = useSessionData(
    session,
    `job:${String(jobId)}`,
    (accessToken, signal) => fetchJob(jobId, { accessToken, signal }),
  );

  if (state.status === 'loading' || sessionEnded) {
    return <PageLoading title="Edit job" label="Loading job…" />;
  }
  if (state.status === 'error') {
    return isNotFound(state.error) ? (
      <JobNotFound />
    ) : (
      <PageLoadFailure error={state.error} onRetry={retry} describe={describeJobRequestFailure} />
    );
  }
  if (state.data.employerId !== session.user.id) {
    return <NotYourJobToEdit />;
  }
  return <EditJobForm job={state.data} session={session} />;
}

/** Edit job form for a job owned by the logged-in employer. */
export function EditJobPage() {
  const session = useSession();
  const { jobId } = useParams();
  const id = parseJobId(jobId);
  if (session === null) {
    return null;
  }
  return id === null ? <JobNotFound /> : <EditJob key={id} jobId={id} session={session} />;
}
