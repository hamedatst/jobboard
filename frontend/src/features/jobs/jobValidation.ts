import type { FieldErrors } from '../../forms/fieldErrors';
import type { EmploymentType, JobDetails, JobStatus, WorkMode } from '../../types/jobs';

// Mirrors the Jobs service rules (services/jobs/app/schemas/jobs.py); the backend remains
// authoritative and re-validates every request.
export const JOB_TEXT_LIMITS = {
  title: { min: 3, max: 120 },
  companyName: { min: 2, max: 100 },
  location: { min: 2, max: 100 },
  description: { min: 30, max: 5000 },
} as const;

type TextField = keyof typeof JOB_TEXT_LIMITS;
export type JobField = TextField | 'workMode' | 'employmentType' | 'status';

/** Job form values; the selects are empty (`''`) until the employer chooses an option. */
export interface JobDraft {
  title: string;
  companyName: string;
  location: string;
  description: string;
  workMode: WorkMode | '';
  employmentType: EmploymentType | '';
  status: JobStatus;
}

export const EMPTY_JOB_DRAFT: JobDraft = {
  title: '',
  companyName: '',
  location: '',
  description: '',
  workMode: '',
  employmentType: '',
  status: 'Published',
};

const FIELD_NAMES: Record<TextField, string> = {
  title: 'job title',
  companyName: 'company name',
  location: 'location',
  description: 'job description',
};

const numberFormat = new Intl.NumberFormat('en');

function requiredMessage(field: TextField): string {
  return `Enter a ${FIELD_NAMES[field]}.`;
}

/** e.g. "Use 3 to 120 characters for the job title." */
export function lengthMessage(field: TextField): string {
  const { min, max } = JOB_TEXT_LIMITS[field];
  return `Use ${numberFormat.format(min)} to ${numberFormat.format(max)} characters for the ${FIELD_NAMES[field]}.`;
}

export const JOB_MESSAGES = {
  workModeRequired: 'Choose a work mode.',
  employmentTypeRequired: 'Choose an employment type.',
  statusRequired: 'Choose whether the job is published or closed.',
} as const;

/** Messages for fields the API rejects with HTTP 422. */
export const SERVER_JOB_FIELD_MESSAGES: Record<JobField, string> = {
  title: lengthMessage('title'),
  companyName: lengthMessage('companyName'),
  location: lengthMessage('location'),
  description: lengthMessage('description'),
  workMode: JOB_MESSAGES.workModeRequired,
  employmentType: JOB_MESSAGES.employmentTypeRequired,
  status: JOB_MESSAGES.statusRequired,
};

/** Counts characters as the backend does (code points of the trimmed text). */
function characterCount(value: string): number {
  return Array.from(value.trim()).length;
}

export function validateJob(draft: JobDraft): FieldErrors<JobField> {
  const errors: FieldErrors<JobField> = {};
  for (const field of Object.keys(JOB_TEXT_LIMITS) as TextField[]) {
    const length = characterCount(draft[field]);
    const { min, max } = JOB_TEXT_LIMITS[field];
    if (length === 0) {
      errors[field] = requiredMessage(field);
    } else if (length < min || length > max) {
      errors[field] = lengthMessage(field);
    }
  }
  if (!draft.workMode) {
    errors.workMode = JOB_MESSAGES.workModeRequired;
  }
  if (!draft.employmentType) {
    errors.employmentType = JOB_MESSAGES.employmentTypeRequired;
  }
  return errors;
}

/** The trimmed details of a valid draft. */
export function jobDetailsFromDraft(draft: JobDraft): JobDetails {
  if (!draft.workMode || !draft.employmentType) {
    throw new Error('jobDetailsFromDraft requires a validated draft');
  }
  return {
    title: draft.title.trim(),
    companyName: draft.companyName.trim(),
    location: draft.location.trim(),
    description: draft.description.trim(),
    workMode: draft.workMode,
    employmentType: draft.employmentType,
  };
}

export function draftFromJob(job: JobDetails & { status: JobStatus }): JobDraft {
  return {
    title: job.title,
    companyName: job.companyName,
    location: job.location,
    description: job.description,
    workMode: job.workMode,
    employmentType: job.employmentType,
    status: job.status,
  };
}
