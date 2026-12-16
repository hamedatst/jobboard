import { useId } from 'react';
import { Link } from 'react-router';
import { NextSteps } from '../features/home/NextSteps';
import { QuickSearchForm } from '../features/jobs/QuickSearchForm';
import { ServiceStatusPanel } from '../features/service-status/ServiceStatusPanel';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import styles from './HomePage.module.css';

/** Start page: a job search, the next steps for each kind of user, and the service status. */
export function HomePage() {
  useDocumentTitle();
  const titleId = useId();

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby={titleId}>
        <p className={styles.eyebrow}>Recruitment made simple</p>
        <h1 id={titleId} className={styles.title}>
          Find your next job or your next hire
        </h1>
        <p className={styles.lead}>
          JobBoard connects employers who publish job opportunities with candidates looking for
          their next role.
        </p>
        <QuickSearchForm />
        <p className={styles.browseAll}>
          Or <Link to="/jobs">browse all published jobs</Link>.
        </p>
      </section>
      <NextSteps />
      <ServiceStatusPanel />
    </div>
  );
}
