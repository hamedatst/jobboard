import { PlatformStatusPanel } from '../features/platform-status/PlatformStatusPanel';
import { pageTitle } from '../utils/pageTitle';
import styles from './HomePage.module.css';

export function HomePage() {
  return (
    <div className={styles.page}>
      <title>{pageTitle()}</title>
      <section className={styles.hero} aria-labelledby="home-title">
        <p className={styles.eyebrow}>Recruitment platform</p>
        <h1 id="home-title" className={styles.title}>
          Connecting employers and job seekers
        </h1>
        <p className={styles.lead}>
          Employers publish and manage job opportunities. Candidates search openings and apply in a
          few steps.
        </p>
      </section>
      <PlatformStatusPanel />
    </div>
  );
}
