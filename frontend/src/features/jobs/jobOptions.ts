import type { SelectOption } from '../../components/ui/SelectField';
import { EMPLOYMENT_TYPES, WORK_MODES } from '../../types/jobs';

/** Drop-down options for filters, with an "any" choice that does not filter. */
export const WORK_MODE_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Any work mode' },
  ...WORK_MODES.map((mode) => ({ value: mode, label: mode })),
];

export const EMPLOYMENT_TYPE_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Any employment type' },
  ...EMPLOYMENT_TYPES.map((type) => ({ value: type, label: type })),
];

/** Drop-down options for the job form, starting with a prompt that is not a valid choice. */
export const WORK_MODE_FORM_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Select a work mode' },
  ...WORK_MODES.map((mode) => ({ value: mode, label: mode })),
];

export const EMPLOYMENT_TYPE_FORM_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Select an employment type' },
  ...EMPLOYMENT_TYPES.map((type) => ({ value: type, label: type })),
];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** A readable calendar date for an ISO timestamp from the API. */
export function formatDate(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}
