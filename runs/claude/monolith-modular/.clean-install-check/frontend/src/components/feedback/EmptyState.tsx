import type { ReactNode } from 'react';

import styles from './EmptyState.module.css';

interface EmptyStateProps {
  title: string;
  description: string;
  /** Heading level that fits the surrounding outline. */
  headingLevel?: 2 | 3;
  action?: ReactNode;
}

/** Explains why a list is empty and offers a way forward. */
export function EmptyState({ title, description, headingLevel = 2, action }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className={styles.empty}>
      <svg
        className={styles.icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M20.25 14.15v4.1a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25v-4.1M20.25 14.15a2.25 2.25 0 0 0-1.6-2.15A48 48 0 0 0 12 11.6c-2.3 0-4.5.15-6.65.4a2.25 2.25 0 0 0-1.6 2.15M20.25 14.15V8.6a2.25 2.25 0 0 0-1.9-2.2 48.5 48.5 0 0 0-1.1-.12M3.75 14.15V8.6a2.25 2.25 0 0 1 1.9-2.2c.37-.05.73-.09 1.1-.12m9.5 0V5.25A2.25 2.25 0 0 0 14 3h-4a2.25 2.25 0 0 0-2.25 2.25v1.03m8.5 0a48.5 48.5 0 0 0-8.5 0" />
      </svg>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.description}>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
