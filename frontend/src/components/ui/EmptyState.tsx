import type { ReactNode } from 'react';

import styles from './EmptyState.module.css';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  /** Heading level: `h1` when the state is the whole page, `h2` inside a page. */
  headingLevel?: 'h1' | 'h2';
  action?: ReactNode;
}

/** Centred message used for empty results, missing pages and recoverable errors. */
export function EmptyState({
  icon,
  title,
  description,
  headingLevel: Heading = 'h2',
  action,
}: EmptyStateProps) {
  return (
    <section className={styles.emptyState}>
      <div className={styles.icon}>{icon}</div>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.description}>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}
