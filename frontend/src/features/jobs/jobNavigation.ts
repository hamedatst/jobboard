import { EMPLOYER_JOBS_PATH, HOME_PATH, MY_APPLICATIONS_PATH } from '../../app/paths';
import { isRecord } from '../../utils/isRecord';

/** Confirmation shown on the employer dashboard after saving a job. */
export interface JobNotice {
  kind: 'created' | 'updated';
  title: string;
}

/** History state understood by the job pages. */
export interface JobNavigationState {
  notice?: JobNotice;
  /** The list a job was opened from, to offer a way back to it. */
  from?: string;
}

const APPLICANTS_PATH = /^\/employer\/jobs\/\d+\/applications(?:\?.*)?$/;

/** Reads a notice from untrusted history state. */
export function readJobNotice(state: unknown): JobNotice | null {
  if (!isRecord(state) || !isRecord(state.notice)) {
    return null;
  }
  const { kind, title } = state.notice;
  if ((kind !== 'created' && kind !== 'updated') || typeof title !== 'string') {
    return null;
  }
  return { kind, title };
}

/** Whether `url` (path and query) shows the list at `path`, on any page. */
function isListUrl(url: string, path: string): boolean {
  return url === path || url.startsWith(`${path}?`);
}

function readFrom(state: unknown): string | undefined {
  const from = isRecord(state) ? state.from : undefined;
  return typeof from === 'string' ? from : undefined;
}

/** Where the "back" link of a job page leads: the list it was opened from, if known. */
export function readBackLink(state: unknown): { to: string; label: string } {
  const from = readFrom(state);
  if (from !== undefined) {
    if (isListUrl(from, EMPLOYER_JOBS_PATH)) {
      return { to: from, label: 'Back to your jobs' };
    }
    if (isListUrl(from, HOME_PATH)) {
      return { to: from, label: 'Back to search results' };
    }
    if (isListUrl(from, MY_APPLICATIONS_PATH)) {
      return { to: from, label: 'Back to your applications' };
    }
    if (APPLICANTS_PATH.test(from)) {
      return { to: from, label: 'Back to applicants' };
    }
  }
  return { to: HOME_PATH, label: 'Browse all jobs' };
}

/**
 * The page of the employer's dashboard a management page was opened from, so that "back",
 * "cancel" and saving return to the same page of the list; the first page otherwise.
 */
export function readDashboardLink(state: unknown): string {
  const from = readFrom(state);
  return from !== undefined && isListUrl(from, EMPLOYER_JOBS_PATH) ? from : EMPLOYER_JOBS_PATH;
}

/** Parses a job id route parameter; `null` when it cannot identify a job. */
export function parseJobId(value: string | undefined): number | null {
  if (value === undefined || !/^[1-9]\d{0,15}$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
