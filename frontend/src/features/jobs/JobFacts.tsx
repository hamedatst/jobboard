import { ClockIcon, LaptopIcon, MapPinIcon } from '../../components/ui/icons';
import type { Job } from '../../types/jobs';
import styles from './JobFacts.module.css';

interface JobFactsProps {
  job: Pick<Job, 'location' | 'workMode' | 'employmentType'>;
}

/** Location, work mode and employment type as labelled chips. */
export function JobFacts({ job }: JobFactsProps) {
  return (
    <ul className={styles.facts}>
      <li className={styles.fact}>
        <MapPinIcon className={styles.icon} />
        <span className="visually-hidden">Location: </span>
        {job.location}
      </li>
      <li className={styles.fact}>
        <LaptopIcon className={styles.icon} />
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
