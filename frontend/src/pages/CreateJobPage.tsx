import { useNavigate } from 'react-router';

import { createJob } from '../api/jobsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { BackLink } from '../components/ui/BackLink';
import { useAccessToken } from '../features/auth/useAccessToken';
import { JobForm } from '../features/jobs/JobForm';
import { EMPLOYER_JOBS_PATH, type JobNavigationState } from '../features/jobs/jobNavigation';
import {
  EMPTY_JOB_DRAFT,
  type JobDraft,
  jobDetailsFromDraft,
} from '../features/jobs/jobValidation';
import { pageTitle } from '../utils/pageTitle';
import styles from './JobFormPage.module.css';

/** Form for publishing a new job; new jobs are published immediately. */
export function CreateJobPage() {
  const navigate = useNavigate();
  const { accessToken, handleAuthError } = useAccessToken();

  async function publish(draft: JobDraft) {
    try {
      const job = await createJob(jobDetailsFromDraft(draft), accessToken);
      const state: JobNavigationState = { notice: { kind: 'created', title: job.title } };
      void navigate(EMPLOYER_JOBS_PATH, { state });
    } catch (error) {
      handleAuthError(error);
      throw error;
    }
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle('Post a job')}</title>
      <PageHeader
        back={<BackLink to={EMPLOYER_JOBS_PATH}>Back to your jobs</BackLink>}
        title="Post a job"
        description="Describe the opening. It’s published in job search as soon as you submit it."
      />
      <JobForm
        initialDraft={EMPTY_JOB_DRAFT}
        submitLabel="Publish job"
        submittingLabel="Publishing…"
        cancelTo={EMPLOYER_JOBS_PATH}
        onSubmit={publish}
      />
    </div>
  );
}
