import { type ReactNode, type Ref, useId } from 'react';

import type { Page } from '../../types/pagination';
import styles from './ListSection.module.css';
import { PaginatedList, type PaginatedListProps } from './PaginatedList';

interface ListSectionProps<T> extends PaginatedListProps<T> {
  title: string;
  /** Status line announced when the list changes, e.g. "Showing 11–20 of 23 jobs." */
  summarize: (page: Page<T>) => string;
  /**
   * The section heading, focused by `onNavigate` when the user replaces the list (another
   * page, retry), so keyboard and screen reader users continue from the new content.
   */
  headingRef: Ref<HTMLHeadingElement>;
  /** Extra controls beside the summary, e.g. "Clear search". */
  actions?: ReactNode;
}

/** A titled page section holding a paginated list, with a live summary of what it shows. */
export function ListSection<T>({
  title,
  summarize,
  headingRef,
  actions,
  onRetry,
  onNavigate,
  ...list
}: ListSectionProps<T>) {
  const headingId = useId();
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.header}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.title}>
          {title}
        </h2>
        <div className={styles.meta}>
          {/* A persistent live region, so screen readers announce each new summary. */}
          <p role="status" className={styles.summary}>
            {list.state.status === 'success' && summarize(list.state.data)}
          </p>
          {actions}
        </div>
      </div>
      <PaginatedList
        {...list}
        onNavigate={onNavigate}
        onRetry={() => {
          onRetry();
          onNavigate();
        }}
      />
    </section>
  );
}
