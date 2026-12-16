import { Link, type To } from 'react-router';
import { ArrowLeftIcon } from './icons';
import styles from './BackLink.module.css';

/** A link back to the list a page belongs to, shown above the page title. */
export function BackLink({ to, children }: { to: To; children: string }) {
  return (
    <Link to={to} className={styles.backLink}>
      <ArrowLeftIcon className={styles.icon} />
      {children}
    </Link>
  );
}
