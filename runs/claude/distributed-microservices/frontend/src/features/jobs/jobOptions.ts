import type { RadioCardOption } from '../../components/form/RadioCardGroup';
import type { SelectOption } from '../../components/form/SelectField';
import {
  EMPLOYMENT_TYPES,
  type EmploymentType,
  type JobStatus,
  WORK_MODES,
  type WorkMode,
} from '../../types/jobs';

export const WORK_MODE_OPTIONS: readonly SelectOption<WorkMode>[] = WORK_MODES.map((mode) => ({
  value: mode,
  label: mode,
}));

export const EMPLOYMENT_TYPE_OPTIONS: readonly SelectOption<EmploymentType>[] =
  EMPLOYMENT_TYPES.map((type) => ({ value: type, label: type }));

export const JOB_STATUS_OPTIONS: readonly RadioCardOption<JobStatus>[] = [
  {
    value: 'Published',
    label: 'Published',
    description: 'Shown in job search. Candidates can find and open it.',
  },
  {
    value: 'Closed',
    label: 'Closed',
    description: 'Hidden from job search. Existing applications are kept.',
  },
];
