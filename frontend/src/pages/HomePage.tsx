import { MY_APPLICATIONS_PATH } from '../applications/paths';
import { useAuth } from '../auth/useAuth';
import { Container } from '../components/layout/Container';
import { ServiceStatus } from '../components/status/ServiceStatus';
import { ButtonLink } from '../components/ui/ButtonLink';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { EMPLOYER_JOBS_PATH, NEW_JOB_PATH } from '../jobs/paths';
import { JOB_SEARCH_PATH } from '../jobs/searchParams';
import styles from './HomePage.module.css';

export function HomePage() {
  useDocumentTitle();
  const { state } = useAuth();
  const role = state.status === 'authenticated' ? state.user.role : null;

  return (
    <>
      <section className={styles.hero}>
        <Container>
          <p className={styles.eyebrow}>Recruitment platform</p>
          <h1 className={styles.title}>Find your next role, or the right person for it</h1>
          <p className={styles.lead}>
            JobBoard connects employers and job seekers. Employers publish and manage job
            openings; candidates browse roles, apply with a cover letter and follow the status of
            every application.
          </p>
          <div className={styles.actions}>
            <ButtonLink to={JOB_SEARCH_PATH}>Browse jobs</ButtonLink>
            {role === 'Candidate' && (
              <ButtonLink to={MY_APPLICATIONS_PATH} variant="secondary">
                My applications
              </ButtonLink>
            )}
            {role === 'Employer' && (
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
        </Container>
      </section>
      <Container className={styles.status}>
        <ServiceStatus />
      </Container>
    </>
  );
}
