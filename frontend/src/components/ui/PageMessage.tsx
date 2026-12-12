import type { ReactNode } from 'react';
import styles from './PageMessage.module.css';

interface PageMessageProps {
  /** Short context shown above the heading, e.g. an error code. */
  eyebrow: string;
  title: string;
  description: string;
  /** Recovery actions such as links or buttons. */
  actions: ReactNode;
}

/** A full-page message for situations such as missing pages or unexpected errors. */
export function PageMessage({ eyebrow, title, description, actions }: PageMessageProps) {
  return (
    <div className={styles.message}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.description}>{description}</p>
      <div className={styles.actions}>{actions}</div>
    </div>
  );
}
