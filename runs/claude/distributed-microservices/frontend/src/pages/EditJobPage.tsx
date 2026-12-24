import { useLocation, useNavigate } from 'react-router';

import { updateJob } from '../api/jobsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { BackLink } from '../components/ui/BackLink';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useAuth } from '../features/auth/useAuth';
import { JobForm } from '../features/jobs/JobForm';
import { JobLoader } from '../features/jobs/JobLoader';
import { NotYourJob } from '../features/jobs/NotYourJob';
import { type JobNavigationState, readDashboardLink } from '../features/jobs/jobNavigation';
import { isJobOwner } from '../features/jobs/jobOwnership';
import { type JobDraft, draftFromJob, jobDetailsFromDraft } from '../features/jobs/jobValidation';
import type { Job } from '../types/jobs';
import { pageTitle } from '../utils/pageTitle';
import styles from './JobFormPage.module.css';

/** Form for changing one of the employer's own jobs, including its status. */
export function EditJobPage() {
  const { user } = useAuth();
  return (
    <JobLoader>
      {(job) =>
        // The API enforces ownership on every change; this avoids offering a form that
        // could only fail.
        isJobOwner(user, job) ? (
          <EditJobForm job={job} />
        ) : (
          <NotYourJob
            title="You can’t edit this job"
            description="Only the employer who posted a job can change it."
          />
        )
      }
    </JobLoader>
  );
}

function EditJobForm({ job }: { job: Job }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { authorizedRequest } = useAccessToken();
  // Back, Cancel and saving all return to the dashboard page the job was opened from.
  const dashboardLink = readDashboardLink(location.state);

  async function save(draft: JobDraft) {
    const changes = { ...jobDetailsFromDraft(draft), status: draft.status };
    const updated = await authorizedRequest((accessToken) =>
      updateJob(job.id, changes, accessToken),
    );
    const state: JobNavigationState = { notice: { kind: 'updated', title: updated.title } };
    void navigate(dashboardLink, { state });
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle(`Edit ${job.title}`)}</title>
      <PageHeader
        back={<BackLink to={dashboardLink}>Back to your jobs</BackLink>}
        title="Edit job"
        description={`Changes to “${job.title}” are visible as soon as you save them.`}
      />
      <JobForm
        initialDraft={draftFromJob(job)}
        includeStatus
        submitLabel="Save changes"
        submittingLabel="Saving…"
        cancelTo={dashboardLink}
        onSubmit={save}
      />
    </div>
  );
}
