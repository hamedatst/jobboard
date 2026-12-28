import type { ApplicationStatus } from '../types/application';

/** User-facing messages about applications, shared by pages and tests. */

/** What each status means to the candidate. */
export const CANDIDATE_STATUS_DESCRIPTIONS: Readonly<Record<ApplicationStatus, string>> = {
  Submitted: 'Waiting for the employer to review your application.',
  Reviewed: 'The employer has reviewed your application.',
  Rejected: 'The employer has decided not to move forward with your application.',
};

/** Title of the panel on a job page that offers to apply. */
export const APPLY_PANEL_TITLE = 'Apply for this job';

export const APPLICATION_SUBMITTED_NOTICE =
  'Your application has been submitted. You can follow its status in My applications.';

export const CLOSED_JOB_APPLICATIONS_NOTICE =
  'This job is closed and no longer accepts applications. You can still review the applications it received.';

export const CLOSED_JOB_ITEM_NOTICE = 'This job has been closed by the employer.';

export const NOT_APPLICATIONS_OWNER_MESSAGE =
  'You can only review applications for job postings that were created with your employer account.';

export function statusUpdatedMessage(candidateEmail: string, status: ApplicationStatus): string {
  return `The application from ${candidateEmail} is now marked as ${status}.`;
}

export function statusUnchangedMessage(candidateEmail: string, status: ApplicationStatus): string {
  return `The application from ${candidateEmail} is already marked as ${status}.`;
}
