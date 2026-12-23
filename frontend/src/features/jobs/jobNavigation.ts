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

export const EMPLOYER_JOBS_PATH = '/employer/jobs';

export function jobPath(id: number): string {
  return `/jobs/${id}`;
}

export function editJobPath(id: number): string {
  return `${EMPLOYER_JOBS_PATH}/${id}/edit`;
}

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

/** Where the "back" link of a job page leads: the list it was opened from, if known. */
export function readBackLink(state: unknown): { to: string; label: string } {
  const from = isRecord(state) ? state.from : undefined;
  if (typeof from === 'string') {
    if (from === EMPLOYER_JOBS_PATH || from.startsWith(`${EMPLOYER_JOBS_PATH}?`)) {
      return { to: from, label: 'Back to your jobs' };
    }
    if (from === '/' || from.startsWith('/?')) {
      return { to: from, label: 'Back to search results' };
    }
  }
  return { to: '/', label: 'Browse all jobs' };
}

/** Parses a job id route parameter; `null` when it cannot identify a job. */
export function parseJobId(value: string | undefined): number | null {
  if (value === undefined || !/^[1-9]\d{0,15}$/.test(value)) {
    return null;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export const NEW_JOB_PATH = `${EMPLOYER_JOBS_PATH}/new`;
