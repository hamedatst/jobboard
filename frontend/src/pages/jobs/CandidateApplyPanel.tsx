import { useState } from 'react';

import { fetchMyApplications, submitApplication } from '../../api/applications';
import { errorMessage } from '../../api/client';
import { APPLY_PANEL_TITLE } from '../../applications/messages';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { ApplicationForm } from '../../components/applications/ApplicationForm';
import { Alert } from '../../components/feedback/Alert';
import { Panel } from '../../components/layout/Panel';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { useApiResource } from '../../hooks/useApiResource';
import type { Application } from '../../types/application';
import type { Job } from '../../types/job';
import { AppliedSummary } from './AppliedSummary';
import styles from './CandidateApplyPanel.module.css';

interface CandidateApplyPanelProps {
  job: Job;
  candidateId: number;
}

/**
 * For a signed-in candidate: their application for the job if there is one,
 * otherwise the application form.
 */
export function CandidateApplyPanel({ job, candidateId }: CandidateApplyPanelProps) {
  const { authorized } = useAuthorizedRequest();
  const [justSubmitted, setJustSubmitted] = useState(false);
  const existing = useApiResource<Application | null>(
    `${String(candidateId)}:${String(job.id)}`,
    async (signal) => {
      const page = await authorized((accessToken) =>
        fetchMyApplications(1, accessToken, { jobId: job.id, signal }),
      );
      return page.items[0] ?? null;
    },
  );
  const { state } = existing;

  if (state.status === 'loading') {
    return (
      <Panel title={APPLY_PANEL_TITLE}>
        <p role="status" className={styles.loading}>
          <Spinner />
          Checking your applications…
        </p>
      </Panel>
    );
  }
  if (state.status === 'error') {
    return (
      <Panel title={APPLY_PANEL_TITLE}>
        <Alert variant="error">
          <p>{errorMessage(state.error)}</p>
          <Button variant="secondary" className={styles.retry} onClick={existing.reload}>
            Try again
          </Button>
        </Alert>
      </Panel>
    );
  }
  if (state.data) {
    return <AppliedSummary application={state.data} justSubmitted={justSubmitted} />;
  }
  return (
    <Panel title={APPLY_PANEL_TITLE}>
      <p className={styles.intro}>
        The employer will see your cover letter, your résumé link and your account email address.
      </p>
      <ApplicationForm
        onSubmit={async (submission) => {
          const application = await authorized((accessToken) =>
            submitApplication(job.id, submission, accessToken),
          );
          setJustSubmitted(true);
          existing.updateData(() => application);
        }}
      />
    </Panel>
  );
}
