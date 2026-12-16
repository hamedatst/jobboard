import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { ButtonLink } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { returnTo, type LoginPageState } from '../auth/navigationState';
import { useSession } from '../auth/useSession';
import { ApplicationForm, type ApplicationOutcome } from './ApplicationForm';
import styles from './ApplySection.module.css';

const OUTCOME_MESSAGES: Record<
  ApplicationOutcome,
  { tone: 'success' | 'info' | 'warning'; title: string; description: string }
> = {
  submitted: {
    tone: 'success',
    title: 'Application submitted',
    description: 'The employer can now review it. You can follow its status in your applications.',
  },
  'already-applied': {
    tone: 'info',
    title: 'You have already applied for this job',
    description:
      'Each job accepts one application per candidate. See its status in your applications.',
  },
  closed: {
    tone: 'warning',
    title: 'This job no longer accepts applications',
    description: 'The employer closed it while you were writing. Your text was not sent.',
  },
};

/** The result of a submission; takes focus so that screen reader users hear it. */
function OutcomeMessage({ outcome }: { outcome: ApplicationOutcome }) {
  const ref = useRef<HTMLDivElement>(null);
  const message = OUTCOME_MESSAGES[outcome];

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div ref={ref} tabIndex={-1} className={styles.outcome}>
      <Alert tone={message.tone} title={message.title}>
        <p>{message.description}</p>
      </Alert>
      <div className={styles.actions}>
        <ButtonLink to="/applications">View my applications</ButtonLink>
        <ButtonLink to="/jobs" variant="secondary">
          Browse more jobs
        </ButtonLink>
      </div>
    </div>
  );
}

/**
 * Applying on the job page: the form for candidates, a login prompt for visitors, nothing for
 * employers (they cannot apply). Shown for published jobs only.
 */
export function ApplySection({ jobId }: { jobId: number }) {
  const session = useSession();
  const location = useLocation();
  const headingId = useId();
  const [outcome, setOutcome] = useState<ApplicationOutcome | null>(null);

  if (session?.user.role === 'Employer') {
    return null;
  }

  // Logging in or registering returns to this job with its router state, so "Back to jobs"
  // still leads to the results page and filters the job was opened from.
  const returnState: LoginPageState = returnTo(location);

  return (
    <Card aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className={styles.title}>
        Apply for this job
      </h2>
      {session === null ? (
        <>
          <p>Log in with a candidate account to apply. It only takes a cover letter.</p>
          <div className={styles.actions}>
            <ButtonLink to="/login" state={returnState}>
              Log in to apply
            </ButtonLink>
            <ButtonLink to="/register" state={returnState} variant="secondary">
              Create an account
            </ButtonLink>
          </div>
        </>
      ) : outcome === null ? (
        <ApplicationForm jobId={jobId} session={session} onOutcome={setOutcome} />
      ) : (
        <OutcomeMessage outcome={outcome} />
      )}
      {session !== null && outcome === null ? (
        <p className={styles.note}>
          You can follow your applications in <Link to="/applications">My applications</Link>.
        </p>
      ) : null}
    </Card>
  );
}
