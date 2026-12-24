import { useNavigate } from 'react-router';

import { createJob } from '../../api/jobs';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { JobForm } from '../../components/jobs/JobForm';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { jobPublishedNotice } from '../../jobs/messages';
import { EMPLOYER_JOBS_PATH } from '../../jobs/paths';
import { EMPTY_JOB_FORM, toJobDetails, type JobFormValues } from '../../jobs/validation';
import type { AppLocationState } from '../../navigation/locationState';
import { JobFormPage } from './JobFormPage';

/** Form to publish a new job; new jobs are published right away. */
export function CreateJobPage() {
  useDocumentTitle('Post a job');
  const navigate = useNavigate();
  const { authorized } = useAuthorizedRequest();

  async function publish(values: JobFormValues) {
    const job = await authorized((accessToken) => createJob(toJobDetails(values), accessToken));
    const nextState: AppLocationState = { notice: jobPublishedNotice(job.title) };
    await navigate(EMPLOYER_JOBS_PATH, { state: nextState });
  }

  return (
    <JobFormPage
      title="Post a job"
      description="Describe the opening. It is published as soon as you submit the form and appears in the public job search."
    >
      <JobForm
        initialValues={EMPTY_JOB_FORM}
        submitLabel="Publish job"
        submittingLabel="Publishing…"
        cancelPath={EMPLOYER_JOBS_PATH}
        onSubmit={publish}
      />
    </JobFormPage>
  );
}
