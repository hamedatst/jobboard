import { MY_APPLICATIONS_PATH } from '../applications/paths';
import type { AuthState } from '../auth/AuthContext';
import { useAuth } from '../auth/useAuth';
import { Container } from '../components/layout/Container';
import { ServiceStatus } from '../components/status/ServiceStatus';
import { ButtonLink } from '../components/ui/ButtonLink';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { EMPLOYER_JOBS_PATH, NEW_JOB_PATH } from '../jobs/paths';
import { JOB_SEARCH_PATH } from '../jobs/searchParams';
import type { Role } from '../types/user';
import styles from './HomePage.module.css';
import { HowItWorks } from './HowItWorks';

/** Who is looking at the page; `null` while a stored session is being restored. */
type Viewer = Role | 'Guest' | null;

function viewerOf(state: AuthState): Viewer {
  if (state.status === 'restoring') {
    return null;
  }
  return state.status === 'authenticated' ? state.user.role : 'Guest';
}

/**
 * The next steps offered in the introduction. Account-specific actions wait
 * until the session is known, so that guest actions do not flash.
 */
function HeroActions({ viewer }: { viewer: Viewer }) {
  return (
    <div className={styles.actions}>
      <ButtonLink to={JOB_SEARCH_PATH}>Browse jobs</ButtonLink>
      {viewer === 'Guest' && (
        <ButtonLink to="/register" variant="secondary">
          Create an account
        </ButtonLink>
      )}
      {viewer === 'Candidate' && (
        <ButtonLink to={MY_APPLICATIONS_PATH} variant="secondary">
          My applications
        </ButtonLink>
      )}
      {viewer === 'Employer' && (
        <>
          <ButtonLink to={NEW_JOB_PATH} variant="secondary">
            Post a job
          </ButtonLink>
          <ButtonLink to={EMPLOYER_JOBS_PATH} variant="secondary">
            Manage my jobs
          </ButtonLink>
        </>
      )}
    </div>
  );
}

/**
 * Landing page: what JobBoard offers with the next steps for the current
 * account, how the candidate and employer workflows work, and the current
 * service status.
 */
export function HomePage() {
  useDocumentTitle();
  const { state } = useAuth();

  return (
    <>
      <section className={styles.hero}>
        <Container>
          <p className={styles.eyebrow}>Recruitment platform</p>
          <h1 className={styles.title}>Find your next role, or the right person for it</h1>
          <p className={styles.lead}>
            JobBoard connects employers and job seekers. Employers publish and manage job openings;
            candidates browse roles, apply with a cover letter and follow the status of every
            application.
          </p>
          <HeroActions viewer={viewerOf(state)} />
        </Container>
      </section>
      <Container className={styles.content}>
        <HowItWorks />
        <ServiceStatus />
      </Container>
    </>
  );
}
