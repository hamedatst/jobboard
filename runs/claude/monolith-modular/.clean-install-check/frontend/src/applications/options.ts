import type { SelectOption } from '../components/forms/SelectField';
import { APPLICATION_STATUSES, type ApplicationStatus } from '../types/application';

/** The statuses an employer can choose for an application. */
export const APPLICATION_STATUS_OPTIONS: readonly SelectOption[] = APPLICATION_STATUSES.map(
  (status) => ({ value: status, label: status }),
);

/** The application status named by `value`, e.g. a selected option. */
export function parseApplicationStatus(value: string): ApplicationStatus | undefined {
  return APPLICATION_STATUSES.find((status) => status === value);
}
