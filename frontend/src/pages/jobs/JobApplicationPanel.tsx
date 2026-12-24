import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { fetchMyApplications, submitApplication } from '../../api/applications';
import { errorMessage } from '../../api/client';
import {
  APPLICATION_SUBMITTED_NOTICE,
  CANDIDATE_STATUS_DESCRIPTIONS,
} from '../../applications/messages';
import { MY_APPLICATIONS_PATH } from '../../applications/paths';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { ApplicationForm } from '../../components/applications/ApplicationForm';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { Alert } from '../../components/feedback/Alert';
import { Panel } from '../../components/layout/Panel';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { Spinner } from '../../components/ui/Spinner';
import { useApiResource } from '../../hooks/useApiResource';
import { returnStateFor } from '../../navigation/locationState';
import type { Application } from '../../types/application';
import type { Job } from '../../types/job';
import { formatDate } from '../../utils/format';
import styles from './JobApplicationPanel.module.css';

const APPLY_TITLE = 'Apply for this job';

/** Guests are invited to log in (or register) and come back to this job. */
function GuestPrompt() {
  const location = useLocation();
  // Return to this job after logging in, and keep its way back to the search results.
  const returnState = returnStateFor(location);
  return (
    <Panel title={APPLY_TITLE}>
      <p>Log in with a candidate account to apply. New to JobBoard? Create an account first.</p>
      <div className={styles.actions}>
        <ButtonLink to="/login" state={returnState} fullWidth>
          Log in to apply
        </ButtonLink>
        <ButtonLink to="/register" state={returnState} variant="secondary" fullWidth>
          Create an account
        </ButtonLink>
      </div>
    </Panel>
  );
}

interface AppliedSummaryProps {
  application: Application;
  /** The candidate has just submitted the application on this page. */
  justSubmitted: boolean;
}

/** The candidate's existing application for the job. */
function AppliedSummary({ application, justSubmitted }: AppliedSummaryProps) {
  const noticeRef = useRef<HTMLDivElement>(null);
  // The form, which had the focus, is gone: move focus to the confirmation.
  useEffect(() => {
    if (justSubmitted) {
      noticeRef.current?.focus();
    }
  }, [justSubmitted]);

  return (
    <Panel title="Your application">
      {justSubmitted ? (
        <Alert variant="success" ref={noticeRef}>
          {APPLICATION_SUBMITTED_NOTICE}
        </Alert>
      ) : (
        <p>You have already applied for this job.</p>
      )}
      <dl className={styles.facts}>
        <div>
          <dt>Applied</dt>
          <dd>
            <time dateTime={application.createdAt}>{formatDate(application.createdAt)}</time>
          </dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <ApplicationStatusBadge status={application.status} />
            <p className={styles.statusDescription}>
              {CANDIDATE_STATUS_DESCRIPTIONS[application.status]}
            </p>
          </dd>
        </div>
      </dl>
      <ButtonLink to={MY_APPLICATIONS_PATH} variant="secondary" fullWidth>
        View my applications
      </ButtonLink>
    </Panel>
  );
}

/**
 * For a signed-in candidate: their application for the job if there is one,
 * otherwise the application form.
 */
function CandidateApplyPanel({ job, candidateId }: { job: Job; candidateId: number }) {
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
      <Panel title={APPLY_TITLE}>
        <p role="status" className={styles.loading}>
          <Spinner />
          Checking your applications…
        </p>
      </Panel>
    );
  }
  if (state.status === 'error') {
    return (
      <Panel title={APPLY_TITLE}>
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
    <Panel title={APPLY_TITLE}>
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

/**
 * How the viewer can apply for a published job: guests are asked to log in,
 * candidates apply or see their application, employers learn that only
 * candidates apply. (The job's own employer gets management actions instead.)
 */
export function JobApplicationPanel({ job }: { job: Job }) {
  const { user } = useAuthorizedRequest();
  if (user === null) {
    return <GuestPrompt />;
  }
  if (user.role !== 'Candidate') {
    return (
      <Panel title="Applications">
        <p>
          Only candidate accounts can apply for jobs. You are signed in with an employer account.
        </p>
      </Panel>
    );
  }
  return <CandidateApplyPanel job={job} candidateId={user.id} />;
}
