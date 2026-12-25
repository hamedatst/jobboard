import type { ReactNode } from 'react';

import styles from './DescriptionList.module.css';

/** A list of labelled facts (`<dl>`), e.g. the summary of a job. */
export function DescriptionList({ children }: { children: ReactNode }) {
  return <dl className={styles.list}>{children}</dl>;
}

interface DescriptionItemProps {
  term: string;
  children: ReactNode;
}

/** One fact of a `DescriptionList`: a muted label above its value. */
export function DescriptionItem({ term, children }: DescriptionItemProps) {
  return (
    <div>
      <dt className={styles.term}>{term}</dt>
      <dd className={styles.description}>{children}</dd>
    </div>
  );
}
