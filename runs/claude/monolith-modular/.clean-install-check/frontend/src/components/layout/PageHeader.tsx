import type { ReactNode } from 'react';

import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Primary actions of the page, e.g. a "Post a job" link. */
  actions?: ReactNode;
  /** Shown above the title, e.g. a link back to the previous page. */
  before?: ReactNode;
}

/** Title area of a page: heading, introduction and page-level actions. */
export function PageHeader({ title, description, actions, before }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      {before}
      <div className={styles.row}>
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          {description && <p className={styles.description}>{description}</p>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  );
}
