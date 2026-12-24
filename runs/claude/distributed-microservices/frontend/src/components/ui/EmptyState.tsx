import type { ReactNode } from 'react';

import { cx } from '../../utils/classNames';
import styles from './EmptyState.module.css';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  /** Heading level: `h1` when the state is the whole page, lower inside a page section. */
  headingLevel?: 'h1' | 'h2' | 'h3';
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
    <section className={cx(styles.emptyState, Heading === 'h1' && styles.page)}>
      <div className={styles.icon}>{icon}</div>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.description}>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </section>
  );
}
