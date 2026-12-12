import type { AlertTone } from '../../components/ui/Alert';
import type { StatusTone } from '../../components/ui/StatusBadge';
import type { ServiceHealth, ServiceState } from '../../types/health';

export interface StatusIndicator {
  tone: StatusTone;
  label: string;
}

export const CHECKING_INDICATOR: StatusIndicator = { tone: 'pending', label: 'Checking…' };

const STATE_INDICATORS: Record<ServiceState, StatusIndicator> = {
  operational: { tone: 'success', label: 'Operational' },
  unavailable: { tone: 'danger', label: 'Unavailable' },
  unknown: { tone: 'neutral', label: 'Unknown' },
};

export function indicatorFor(state: ServiceState): StatusIndicator {
  return STATE_INDICATORS[state];
}

/** One-sentence overall status, suitable for a live-region announcement. */
export function summarizeHealth(health: ServiceHealth): string {
  if (health.api !== 'operational') {
    return 'The JobBoard API could not be reached.';
  }
  if (health.database !== 'operational') {
    return 'The API is running, but the database is unavailable.';
  }
  return 'All services are operational.';
}

export interface HealthProblem {
  tone: AlertTone;
  title: string;
  guidance: string;
}

/** Explains what is wrong and what to do next, or `null` when everything works. */
export function describeProblem(health: ServiceHealth): HealthProblem | null {
  if (health.api !== 'operational') {
    return {
      tone: 'danger',
      title: 'API unreachable',
      guidance: 'Make sure the backend service is running, then select “Check again”.',
    };
  }
  if (health.database !== 'operational') {
    return {
      tone: 'warning',
      title: 'Database unavailable',
      guidance:
        'The API cannot reach its database right now. Service resumes automatically once the database is available again.',
    };
  }
  return null;
}
