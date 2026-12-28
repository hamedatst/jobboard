import { useId, useRef, type ReactNode } from 'react';

import { errorMessage } from '../../api/client';
import type { ResourceState } from '../../hooks/useApiResource';
import { useFocusOnChange } from '../../hooks/useFocusOnChange';
import type { Page } from '../../types/page';
import { formatCount, formatNumber } from '../../utils/format';
import { Alert } from '../feedback/Alert';
import { EmptyState } from '../feedback/EmptyState';
import { Pagination } from '../navigation/Pagination';
import { pageCount } from '../navigation/pageWindow';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import { Spinner } from '../ui/Spinner';
import styles from './PagedListSection.module.css';

export interface Noun {
  singular: string;
  plural: string;
}

interface PagedListSectionProps<T> {
  title: string;
  /** Identifies the requested list and page; focus moves to the title when it changes. */
  focusKey: string;
  state: ResourceState<Page<T>>;
  onRetry: () => void;
  /** What the list contains, e.g. `{ singular: 'job', plural: 'jobs' }`. */
  noun: Noun;
  /** The page number in the URL (may lie beyond the last page). */
  requestedPage: number;
  pathForPage: (page: number) => string;
  /** Names the pagination landmark, e.g. "Search results pages". */
  paginationLabel: string;
  /** Renders the items of a page, e.g. as a `<ul>`. */
  renderItems: (items: T[]) => ReactNode;
  /** Shown when there are no records at all. */
  empty: ReactNode;
  /** Shown above the list, e.g. the outcome of an action. */
  messages?: ReactNode;
}

/** The loaded page, or the previous one while the next is loading. */
function displayedPage<T>(state: ResourceState<Page<T>>): Page<T> | undefined {
  if (state.status === 'success') {
    return state.data;
  }
  return state.status === 'loading' ? state.previousData : undefined;
}

function summaryOf<T>(state: ResourceState<Page<T>>, noun: Noun): string {
  switch (state.status) {
    case 'loading':
      return `Loading ${noun.plural}…`;
    case 'error':
      return '';
    case 'success': {
      const { items, page, pageSize, total } = state.data;
      const count = formatCount(total, noun.singular, noun.plural);
      if (total === 0) {
        return `No ${noun.plural} found.`;
      }
      if (items.length === 0) {
        return `No ${noun.plural} on page ${formatNumber(page)}; ${count} in total.`;
      }
      const first = (page - 1) * pageSize + 1;
      const last = first + items.length - 1;
      return `Showing ${formatNumber(first)}–${formatNumber(last)} of ${count}.`;
    }
  }
}

/**
 * A titled, paginated list loaded from the API with its loading, error and
 * empty states. The summary ("Showing 1–10 of 25 jobs.") is a live region, so
 * that screen readers announce new results; after a page change focus moves
 * to the title. While the next page loads, the previous one stays visible.
 */
export function PagedListSection<T>({
  title,
  focusKey,
  state,
  onRetry,
  noun,
  requestedPage,
  pathForPage,
  paginationLabel,
  renderItems,
  empty,
  messages,
}: PagedListSectionProps<T>) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusOnChange(headingRef, focusKey);

  const page = displayedPage(state);
  const isLoading = state.status === 'loading';
  const lastPage = page ? pageCount(page.total, page.pageSize) : 1;

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.header}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.heading}>
          {title}
        </h2>
        <p role="status" className={styles.summary}>
          {isLoading && <Spinner />}
          {summaryOf(state, noun)}
        </p>
      </div>

      {messages}

      {state.status === 'error' && (
        <Alert variant="error" className={styles.error}>
          <p>{errorMessage(state.error)}</p>
          <Button variant="secondary" className={styles.retry} onClick={onRetry}>
            Try again
          </Button>
        </Alert>
      )}

      {page && page.items.length > 0 && (
        <div className={styles.items} aria-busy={isLoading || undefined}>
          {renderItems(page.items)}
        </div>
      )}

      {state.status === 'success' && state.data.total === 0 && empty}

      {state.status === 'success' && state.data.total > 0 && state.data.items.length === 0 && (
        <EmptyState
          headingLevel={3}
          title="This page is empty"
          description={`The list ends on page ${formatNumber(lastPage)}.`}
          action={
            <ButtonLink to={pathForPage(lastPage)}>Go to page {formatNumber(lastPage)}</ButtonLink>
          }
        />
      )}

      {page && (
        <Pagination
          label={paginationLabel}
          page={requestedPage}
          pageSize={page.pageSize}
          total={page.total}
          pathForPage={pathForPage}
        />
      )}
    </section>
  );
}
