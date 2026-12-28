import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { Panel } from '../../components/layout/Panel';
import type { Job } from '../../types/job';
import { CandidateApplyPanel } from './CandidateApplyPanel';
import { GuestApplyPrompt } from './GuestApplyPrompt';

/**
 * How the viewer can apply for a published job: guests are asked to log in,
 * candidates apply or see their application, employers learn that only
 * candidates apply. (The job's own employer gets management actions instead.)
 */
export function JobApplicationPanel({ job }: { job: Job }) {
  const { user } = useAuthorizedRequest();
  if (user === null) {
    return <GuestApplyPrompt />;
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
