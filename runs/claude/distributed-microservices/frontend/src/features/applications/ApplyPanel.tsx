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
import { HOME_PATH, LOGIN_PATH, MY_APPLICATIONS_PATH, REGISTER_PATH } from '../../app/paths';
import { Alert } from '../../components/ui/Alert';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { FormattedDate } from '../../components/ui/FormattedDate';
import { LoadingIndicator } from '../../components/ui/LoadingIndicator';
import { Panel } from '../../components/ui/Panel';
import { RetryAlert } from '../../components/ui/RetryAlert';
import type { ResourceState } from '../../hooks/useResource';
import type { Application } from '../../types/applications';
import type { Job } from '../../types/jobs';
import { returnTo } from '../auth/redirects';
import { useAccessToken } from '../auth/useAccessToken';
import { useAuth } from '../auth/useAuth';
import { useAuthorizedResource } from '../auth/useAuthorizedResource';
import { ApplicationForm } from './ApplicationForm';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import styles from './ApplyPanel.module.css';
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
        <ButtonLink to={LOGIN_PATH} state={back}>
          Sign in to apply
        </ButtonLink>
        <ButtonLink to={REGISTER_PATH} state={back} variant="secondary">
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
  const { authorizedRequest } = useAccessToken();
  const existing = useAuthorizedResource(`my-application|${job.id}`, (context) =>
    findMyApplication(job.id, context),
  );
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  async function apply(draft: ApplicationDraft) {
    let next: Outcome;
    try {
      const application = await authorizedRequest((accessToken) =>
        submitApplication(job.id, submissionFromDraft(draft), accessToken),
      );
      next = { kind: 'submitted', application };
    } catch (error) {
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

  function retry() {
    heading.current?.focus();
    existing.retry();
  }

  // One panel for every state, so its heading keeps focus while the content changes.
  return (
    <Panel title={panelTitle(outcome, existing.state)} headingRef={heading}>
      <CandidatePanelContent
        outcome={outcome}
        existing={existing.state}
        onApply={apply}
        onRetry={retry}
      />
    </Panel>
  );
}

/** "Your application" once the candidate has applied, "Apply for this job" otherwise. */
function panelTitle(outcome: Outcome | null, existing: ResourceState<Application | null>): string {
  if (outcome) {
    return outcome.kind === 'submitted' || outcome.conflict === 'already-applied'
      ? APPLIED_TITLE
      : APPLY_TITLE;
  }
  return existing.status === 'success' && existing.data ? APPLIED_TITLE : APPLY_TITLE;
}

interface CandidatePanelContentProps {
  /** The result of submitting the form, once submitted. */
  outcome: Outcome | null;
  /** The candidate's existing application for this job, if any. */
  existing: ResourceState<Application | null>;
  onApply: (draft: ApplicationDraft) => Promise<void>;
  onRetry: () => void;
}

function CandidatePanelContent({
  outcome,
  existing,
  onApply,
  onRetry,
}: CandidatePanelContentProps) {
  if (outcome?.kind === 'submitted') {
    return (
      <>
        <Alert tone="success" title="Application submitted">
          The employer can now review it. You can follow its status in your applications.
        </Alert>
        <ApplicationSummary application={outcome.application} />
      </>
    );
  }
  if (outcome?.kind === 'conflict') {
    return outcome.conflict === 'already-applied' ? (
      <>
        <Alert tone="info" title="You’ve already applied for this job">
          Each job accepts one application per candidate.
        </Alert>
        <MyApplicationsLink />
      </>
    ) : (
      <>
        <Alert tone="warning" title="This job is no longer accepting applications">
          The employer has closed it, so your application wasn’t sent.
        </Alert>
        <ButtonLink to={HOME_PATH} variant="secondary">
          Find other jobs
        </ButtonLink>
      </>
    );
  }
  switch (existing.status) {
    case 'loading':
      return <LoadingIndicator label="Checking your applications…" />;
    case 'error':
      return (
        <RetryAlert
          title="We couldn’t check whether you’ve applied"
          message={errorMessage(existing.error)}
          onRetry={onRetry}
        />
      );
    case 'success':
      return existing.data ? (
        <ApplicationSummary application={existing.data} />
      ) : (
        <ApplicationForm onSubmit={onApply} />
      );
  }
}

function ApplicationSummary({ application }: { application: Application }) {
  return (
    <>
      <dl className={styles.summary}>
        <div>
          <dt>Applied</dt>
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
