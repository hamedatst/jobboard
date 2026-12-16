import { BriefcaseIcon, ClockIcon, MapPinIcon } from '../../components/ui/icons';
import type { Job } from '../../types/jobs';
import styles from './JobFacts.module.css';

/** Location, work mode, and employment type, each with a label for screen readers. */
export function JobFacts({ job }: { job: Pick<Job, 'location' | 'workMode' | 'employmentType'> }) {
  return (
    <ul className={styles.facts}>
      <li className={styles.fact}>
        <MapPinIcon className={styles.icon} />
        <span className="visually-hidden">Location: </span>
        {job.location}
      </li>
      <li className={styles.fact}>
        <BriefcaseIcon className={styles.icon} />
        <span className="visually-hidden">Work mode: </span>
        {job.workMode}
      </li>
      <li className={styles.fact}>
        <ClockIcon className={styles.icon} />
        <span className="visually-hidden">Employment type: </span>
        {job.employmentType}
      </li>
    </ul>
  );
}
