import type { ChoiceOption } from '../components/forms/ChoiceGroup';
import type { EmploymentType, JobStatus, WorkMode } from '../types/job';

/** Choices offered by the job form, with a short explanation of each value. */

export const WORK_MODE_OPTIONS: readonly ChoiceOption<WorkMode>[] = [
  { value: 'Remote', label: 'Remote', description: 'Work from anywhere, fully off-site.' },
  { value: 'Hybrid', label: 'Hybrid', description: 'A mix of office and remote work.' },
  { value: 'On-site', label: 'On-site', description: 'Work at the company’s premises.' },
];

export const EMPLOYMENT_TYPE_OPTIONS: readonly ChoiceOption<EmploymentType>[] = [
  { value: 'Full-time', label: 'Full-time', description: 'A standard full working week.' },
  { value: 'Part-time', label: 'Part-time', description: 'Reduced working hours.' },
  {
    value: 'Internship',
    label: 'Internship',
    description: 'A training position for students or graduates.',
  },
];

export const JOB_STATUS_OPTIONS: readonly ChoiceOption<JobStatus>[] = [
  { value: 'Published', label: 'Published', description: 'Shown in the public job search.' },
  {
    value: 'Closed',
    label: 'Closed',
    description: 'Hidden from the public job search. You can reopen it later.',
  },
];
