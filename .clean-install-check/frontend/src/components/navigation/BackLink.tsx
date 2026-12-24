import { Link } from 'react-router';

import styles from './BackLink.module.css';

interface BackLinkProps {
  to: string;
  children: string;
}

/** Link back to the page the user came from, e.g. the search results. */
export function BackLink({ to, children }: BackLinkProps) {
  return (
    <Link to={to} className={styles.link}>
      <span aria-hidden="true">←</span>
      {children}
    </Link>
  );
}
