import type { DatabaseStatus } from '../../types/health';

interface ServiceDescription {
  label: string;
  description: string;
}

const SERVICES: Record<string, ServiceDescription> = {
  identity: { label: 'Accounts', description: 'Registration, sign-in and user sessions' },
  jobs: { label: 'Jobs', description: 'Job publishing, search and job details' },
  applications: { label: 'Applications', description: 'Job applications and candidate review' },
};

/** User-facing name and purpose of a backend service reported by the health check. */
export function describeService(name: string): ServiceDescription {
  return SERVICES[name] ?? { label: name, description: 'JobBoard service' };
}

export const DATABASE_LABELS: Record<DatabaseStatus, string> = {
  ok: 'Connected',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
};
