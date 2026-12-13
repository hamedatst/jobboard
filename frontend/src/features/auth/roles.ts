import type { UserRole } from '../../types/auth';

interface RoleDescription {
  label: string;
  /** What this kind of account is for, as described in the SRS user roles. */
  summary: string;
}

export const ROLE_DESCRIPTIONS: Record<UserRole, RoleDescription> = {
  Candidate: {
    label: 'Candidate',
    summary: 'Look for jobs, apply, and follow your applications.',
  },
  Employer: {
    label: 'Employer',
    summary: 'Publish jobs, review candidates, and manage applications.',
  },
};

export const USER_ROLES: readonly UserRole[] = ['Candidate', 'Employer'];
