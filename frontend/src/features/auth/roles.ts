import type { Role } from '../../types/auth';

/** What each account role can do, shown when choosing and reviewing a role. */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  Candidate: 'Find jobs, apply in a few steps and track your applications.',
  Employer: 'Publish job openings, manage them and review applicants.',
};
