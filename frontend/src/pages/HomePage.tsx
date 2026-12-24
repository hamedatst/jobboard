import { Container } from '../components/layout/Container';
import { ServiceStatus } from '../components/status/ServiceStatus';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import styles from './HomePage.module.css';

export function HomePage() {
  useDocumentTitle();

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
        </Container>
      </section>
      <Container className={styles.status}>
        <ServiceStatus />
      </Container>
    </>
  );
}
