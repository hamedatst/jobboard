/** User-facing messages about job postings, shared by pages and tests. */

export const JOB_NOT_FOUND_TITLE = 'Job not found';
export const JOB_NOT_FOUND_MESSAGE =
  'This job posting does not exist or is no longer available. It may have been closed by the employer.';
export const NOT_JOB_OWNER_MESSAGE =
  'You can only edit job postings that were created with your employer account.';
export const CLOSED_JOB_NOTICE =
  'This job is closed. It is hidden from the public job search and only you can see this page.';

export function jobPublishedNotice(title: string): string {
  return `Your job “${title}” has been published.`;
}

export function jobSavedNotice(title: string): string {
  return `Your changes to “${title}” have been saved.`;
}

export function jobUnchangedNotice(title: string): string {
  return `No changes were made to “${title}”.`;
}

export function jobStatusChangedMessage(title: string, closed: boolean): string {
  return closed
    ? `“${title}” is now closed and hidden from the public job search.`
    : `“${title}” has been reopened and is shown in the public job search again.`;
}
