import { useId, type ReactNode } from 'react';

import { classNames } from '../../utils/classNames';
import styles from './Panel.module.css';

interface PanelProps {
  title: string;
  children: ReactNode;
  className?: string;
}

/** A titled card: a section of a page named by its level-2 heading. */
export function Panel({ title, children, className }: PanelProps) {
  const headingId = useId();
  return (
    <section className={classNames(styles.panel, className)} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.title}>
        {title}
      </h2>
      {children}
    </section>
  );
}
