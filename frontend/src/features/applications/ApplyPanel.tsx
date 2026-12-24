import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router';

import {
  type ApplicationConflict,
  ApplicationConflictError,
  findMyApplication,
  submitApplication,
} from '../../api/applicationsApi';
import { errorMessage } from '../../api/httpClient';
import { Alert } from '../../components/ui/Alert';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { FormattedDate } from '../../components/ui/FormattedDate';
import { LoadingIndicator } from '../../components/ui/LoadingIndicator';
import { Panel } from '../../components/ui/Panel';
import { RetryAlert } from '../../components/ui/RetryAlert';
import { useResource } from '../../hooks/useResource';
import type { Application } from '../../types/applications';
import type { Job } from '../../types/jobs';
import { returnTo } from '../auth/redirects';
import { useAccessToken } from '../auth/useAccessToken';
import { useAuth } from '../auth/useAuth';
import { ApplicationForm } from './ApplicationForm';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import styles from './ApplyPanel.module.css';
import { MY_APPLICATIONS_PATH } from './applicationNavigation';
import { type ApplicationDraft, submissionFromDraft } from './applicationValidation';

const APPLY_TITLE = 'Apply for this job';
const APPLIED_TITLE = 'Your application';

/**
 * The application area of a job page (not shown to the job's own employer): a sign-in prompt
 * for guests, the application form or the existing application for candidates, and an
 * explanation for other employers. The API enforces the same rules.
 */
export function ApplyPanel({ job }: { job: Job }) {
  const { user } = useAuth();
  if (!user) {
    return <GuestPrompt />;
  }
  if (user.role !== 'Candidate') {
    return (
      <Panel title={APPLY_TITLE}>
        <p className={styles.muted}>
          You’re signed in with an employer account. Only candidate accounts can apply for jobs.
        </p>
      </Panel>
    );
  }
  return <CandidateApplyPanel key={`${user.id}|${job.id}`} job={job} />;
}

function GuestPrompt() {
  const location = useLocation();
  // Both ways back bring the guest to this job, with its link to the search results intact.
  const back = returnTo(location);
  return (
    <Panel title={APPLY_TITLE}>
      <p className={styles.muted}>
        Sign in with a candidate account to apply. All you need is a short cover letter.
      </p>
      <div className={styles.actions}>
        <ButtonLink to="/login" state={back}>
          Sign in to apply
        </ButtonLink>
        <ButtonLink to="/register" state={back} variant="secondary">
          Create an account
        </ButtonLink>
      </div>
    </Panel>
  );
}

type Outcome =
  | { kind: 'submitted'; application: Application }
  | { kind: 'conflict'; conflict: ApplicationConflict };

function CandidateApplyPanel({ job }: { job: Job }) {
  const { accessToken, handleAuthError } = useAccessToken();
  const { state, retry } = useResource(
    `${job.id}|${accessToken ?? ''}`,
    (signal) => findMyApplication(job.id, { accessToken, signal }),
    { onError: handleAuthError },
  );
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  async function apply(draft: ApplicationDraft) {
    let next: Outcome;
    try {
      const application = await submitApplication(job.id, submissionFromDraft(draft), accessToken);
      next = { kind: 'submitted', application };
    } catch (error) {
      handleAuthError(error);
      if (!(error instanceof ApplicationConflictError)) {
        throw error; // shown by the form
      }
      next = { kind: 'conflict', conflict: error.conflict };
    }
    // Render the outcome first, then move focus to it so that it is announced.
    flushSync(() => {
      setOutcome(next);
    });
    heading.current?.focus();
  }

  if (outcome?.kind === 'submitted') {
    return (
      <Panel title={APPLIED_TITLE} headingRef={heading}>
        <Alert tone="success" title="Application submitted">
          The employer can now review it. You can follow its status in your applications.
        </Alert>
        <ApplicationSummary application={outcome.application} />
      </Panel>
    );
  }
  if (outcome?.kind === 'conflict') {
    return outcome.conflict === 'already-applied' ? (
      <Panel title={APPLIED_TITLE} headingRef={heading}>
        <Alert tone="info" title="You’ve already applied for this job">
          Each job accepts one application per candidate.
        </Alert>
        <MyApplicationsLink />
      </Panel>
    ) : (
      <Panel title={APPLY_TITLE} headingRef={heading}>
        <Alert tone="warning" title="This job is no longer accepting applications">
          The employer has closed it, so your application wasn’t sent.
        </Alert>
        <ButtonLink to="/" variant="secondary">
          Find other jobs
        </ButtonLink>
      </Panel>
    );
  }

  switch (state.status) {
    case 'loading':
      return (
        <Panel title={APPLY_TITLE} headingRef={heading}>
          <LoadingIndicator label="Checking your applications…" />
        </Panel>
      );
    case 'error':
      return (
        <Panel title={APPLY_TITLE} headingRef={heading}>
          <RetryAlert
            title="We couldn’t check whether you’ve applied"
            message={errorMessage(state.error)}
            onRetry={() => {
              heading.current?.focus();
              retry();
            }}
          />
        </Panel>
      );
    case 'success':
      return state.data ? (
        <Panel title={APPLIED_TITLE} headingRef={heading}>
          <ApplicationSummary application={state.data} />
        </Panel>
      ) : (
        <Panel title={APPLY_TITLE} headingRef={heading}>
          <ApplicationForm onSubmit={apply} />
        </Panel>
      );
  }
}

function ApplicationSummary({ application }: { application: Application }) {
  return (
    <>
      <dl className={styles.summary}>
        <div>
          <dt>Submitted</dt>
          <dd>
            <FormattedDate value={application.createdAt} />
          </dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <ApplicationStatusBadge status={application.status} />
          </dd>
        </div>
      </dl>
      <MyApplicationsLink />
    </>
  );
}

function MyApplicationsLink() {
  return (
    <ButtonLink to={MY_APPLICATIONS_PATH} variant="secondary" className={styles.link}>
      View your applications
    </ButtonLink>
  );
}
