import type { FieldErrors } from '../../hooks/useForm';
import { EMPLOYMENT_TYPES, WORK_MODES, type JobInput } from '../../types/jobs';

/** Form values: every field is text; the drop-downs start empty. */
export interface JobFormValues {
  title: string;
  companyName: string;
  location: string;
  workMode: string;
  employmentType: string;
  description: string;
}

export const EMPTY_JOB_FORM: JobFormValues = {
  title: '',
  companyName: '',
  location: '',
  workMode: '',
  employmentType: '',
  description: '',
};

interface TextRule {
  min: number;
  max: number;
  missing: string;
  name: string;
}

/** Length rules from the SRS; surrounding spaces do not count (as in the API). */
export const JOB_TEXT_RULES = {
  title: { min: 3, max: 120, missing: 'Enter a job title.', name: 'Job title' },
  companyName: { min: 2, max: 100, missing: 'Enter the company name.', name: 'Company name' },
  location: { min: 2, max: 100, missing: 'Enter a location.', name: 'Location' },
  description: { min: 30, max: 5000, missing: 'Enter a job description.', name: 'Description' },
} satisfies Record<string, TextRule>;

type TextField = keyof typeof JOB_TEXT_RULES;

/** Length in characters as the API counts them (Unicode code points). */
export function characterCount(value: string): number {
  return Array.from(value.trim()).length;
}

const numberFormat = new Intl.NumberFormat('en');

export function textLengthMessage(field: TextField, value: string): string | undefined {
  const rule = JOB_TEXT_RULES[field];
  const length = characterCount(value);
  if (length === 0) {
    return rule.missing;
  }
  if (length < rule.min) {
    return `${rule.name} must be at least ${numberFormat.format(rule.min)} characters.`;
  }
  if (length > rule.max) {
    return `${rule.name} must be at most ${numberFormat.format(rule.max)} characters.`;
  }
  return undefined;
}

export function validateJob(values: JobFormValues): FieldErrors<keyof JobFormValues> {
  const errors: FieldErrors<keyof JobFormValues> = {};
  for (const field of Object.keys(JOB_TEXT_RULES) as TextField[]) {
    const message = textLengthMessage(field, values[field]);
    if (message) {
      errors[field] = message;
    }
  }
  if (!(WORK_MODES as readonly string[]).includes(values.workMode)) {
    errors.workMode = 'Choose a work mode.';
  }
  if (!(EMPLOYMENT_TYPES as readonly string[]).includes(values.employmentType)) {
    errors.employmentType = 'Choose an employment type.';
  }
  return errors;
}

/** Trimmed API input from values that passed `validateJob`. */
export function toJobInput(values: JobFormValues): JobInput {
  return {
    title: values.title.trim(),
    companyName: values.companyName.trim(),
    location: values.location.trim(),
    description: values.description.trim(),
    workMode: values.workMode as JobInput['workMode'],
    employmentType: values.employmentType as JobInput['employmentType'],
  };
}
