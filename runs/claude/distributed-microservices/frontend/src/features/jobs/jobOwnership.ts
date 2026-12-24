import type { User } from '../../types/auth';
import type { Job } from '../../types/jobs';

/**
 * Whether `user` posted `job` and may manage it. Used only to choose what to display: the
 * jobs and applications services enforce ownership on every request.
 */
export function isJobOwner(user: User | null, job: Job): boolean {
  return user?.role === 'Employer' && user.id === job.employerId;
}
