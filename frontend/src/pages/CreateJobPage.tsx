import { useLocation, useNavigate } from 'react-router';

import { createJob } from '../api/jobsApi';
import { EMPLOYER_JOBS_PATH } from '../app/paths';
import { PageHeader } from '../components/layout/PageHeader';
import { BackLink } from '../components/ui/BackLink';
import { useAccessToken } from '../features/auth/useAccessToken';
import { JobForm } from '../features/jobs/JobForm';
import { type JobNavigationState, readDashboardLink } from '../features/jobs/jobNavigation';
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
  const location = useLocation();
  const { authorizedRequest } = useAccessToken();
  // Back and Cancel return to the dashboard page the form was opened from.
  const dashboardLink = readDashboardLink(location.state);

  async function publish(draft: JobDraft) {
    const job = await authorizedRequest((accessToken) =>
      createJob(jobDetailsFromDraft(draft), accessToken),
    );
    // The dashboard lists the newest jobs first, so the new job is at the top of page one.
    const state: JobNavigationState = { notice: { kind: 'created', title: job.title } };
    void navigate(EMPLOYER_JOBS_PATH, { state });
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle('Post a job')}</title>
      <PageHeader
        back={<BackLink to={dashboardLink}>Back to your jobs</BackLink>}
        title="Post a job"
        description="Describe the opening. It’s published in job search as soon as you submit it."
      />
      <JobForm
        initialDraft={EMPTY_JOB_DRAFT}
        submitLabel="Publish job"
        submittingLabel="Publishing…"
        cancelTo={dashboardLink}
        onSubmit={publish}
      />
    </div>
  );
}
