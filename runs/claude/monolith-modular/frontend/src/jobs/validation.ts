import type { FormErrors } from '../types/forms';
import type { EmploymentType, JobChanges, JobDetails, JobStatus, WorkMode } from '../types/job';
import { formatNumber } from '../utils/format';
import { countCharacters } from '../utils/text';

/**
 * Client-side checks of the job form, mirroring the backend rules (SRS "Job
 * management"). They give immediate feedback; the backend remains
 * authoritative and its validation errors are shown on the same fields.
 */

export interface JobFormValues {
  title: string;
  companyName: string;
  description: string;
  location: string;
  workMode: WorkMode | null;
  employmentType: EmploymentType | null;
  status: JobStatus;
}

type TextField = 'title' | 'companyName' | 'description' | 'location';

const EDITABLE_FIELDS = [
  'title',
  'companyName',
  'description',
  'location',
  'workMode',
  'employmentType',
  'status',
] as const satisfies readonly (keyof JobChanges)[];

interface TextRule {
  /** Name of the field in messages, e.g. "Job title". */
  name: string;
  required: string;
  min: number;
  max: number;
}

export const JOB_TEXT_RULES: Readonly<Record<TextField, TextRule>> = {
  title: { name: 'Job title', required: 'Enter a job title.', min: 3, max: 120 },
  companyName: { name: 'Company name', required: 'Enter the company name.', min: 2, max: 100 },
  description: {
    name: 'Description',
    required: 'Enter a description of the job.',
    min: 30,
    max: 5000,
  },
  location: { name: 'Location', required: 'Enter the location.', min: 2, max: 100 },
};

export const EMPTY_JOB_FORM: JobFormValues = {
  title: '',
  companyName: '',
  description: '',
  location: '',
  workMode: null,
  employmentType: null,
  status: 'Published',
};

/** Guidance for a text field, e.g. "Between 3 and 120 characters." */
export function lengthHint(field: TextField): string {
  const { min, max } = JOB_TEXT_RULES[field];
  return `Between ${formatNumber(min)} and ${formatNumber(max)} characters.`;
}

function checkText(field: TextField, value: string): string | undefined {
  const rule = JOB_TEXT_RULES[field];
  const length = countCharacters(value.trim());
  if (length === 0) {
    return rule.required;
  }
  if (length < rule.min) {
    return `${rule.name} must be at least ${formatNumber(rule.min)} characters.`;
  }
  if (length > rule.max) {
    return `${rule.name} must be at most ${formatNumber(rule.max)} characters.`;
  }
  return undefined;
}

export function validateJob(values: JobFormValues): FormErrors<keyof JobFormValues> {
  return {
    title: checkText('title', values.title),
    companyName: checkText('companyName', values.companyName),
    description: checkText('description', values.description),
    location: checkText('location', values.location),
    workMode: values.workMode ? undefined : 'Choose a work mode.',
    employmentType: values.employmentType ? undefined : 'Choose an employment type.',
  };
}

/** The form values of an existing job. */
export function jobFormValues(job: JobDetails & { status: JobStatus }): JobFormValues {
  return {
    title: job.title,
    companyName: job.companyName,
    description: job.description,
    location: job.location,
    workMode: job.workMode,
    employmentType: job.employmentType,
    status: job.status,
  };
}

/**
 * The job details entered in a validated form, with surrounding whitespace
 * removed. Throws if a choice is missing, which validation prevents.
 */
export function toJobDetails(values: JobFormValues): JobDetails {
  const { workMode, employmentType } = values;
  if (workMode === null || employmentType === null) {
    throw new Error('The job form was submitted without a work mode or employment type.');
  }
  return {
    title: values.title.trim(),
    companyName: values.companyName.trim(),
    description: values.description.trim(),
    location: values.location.trim(),
    workMode,
    employmentType,
  };
}

/** The fields of `job` that the validated form `values` change. */
export function jobChanges(
  job: JobDetails & { status: JobStatus },
  values: JobFormValues,
): JobChanges {
  const next: Required<JobChanges> = { ...toJobDetails(values), status: values.status };
  const changes: JobChanges = {};
  for (const field of EDITABLE_FIELDS) {
    if (next[field] !== job[field]) {
      Object.assign(changes, { [field]: next[field] });
    }
  }
  return changes;
}
