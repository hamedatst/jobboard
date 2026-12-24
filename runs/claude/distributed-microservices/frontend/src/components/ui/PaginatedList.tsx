import type { ReactNode } from 'react';
import type { To } from 'react-router';

import { errorMessage } from '../../api/httpClient';
import type { ResourceState } from '../../hooks/useResource';
import type { Page } from '../../types/pagination';
import { cx } from '../../utils/classNames';
import { pageCount } from '../../utils/pagination';
import { ButtonLink } from './ButtonLink';
import { EmptyState } from './EmptyState';
import { LoadingIndicator } from './LoadingIndicator';
import { Pagination } from './Pagination';
import styles from './PaginatedList.module.css';
import { RetryAlert } from './RetryAlert';

export interface PaginatedListProps<T> {
  state: ResourceState<Page<T>>;
  /** e.g. "Loading your jobs…" */
  loadingLabel: string;
  /** e.g. "We couldn’t load your jobs" */
  errorTitle: string;
  onRetry: () => void;
  /** Shown when there are no records at all. */
  emptyState: ReactNode;
  /** Plural noun used when a page past the end is requested, e.g. "jobs". */
  itemsNoun: string;
  /** Icon of the empty states. */
  icon: ReactNode;
  /** Accessible name of the pagination landmark. */
  paginationLabel: string;
  /** Called when the user replaces the list (another page), e.g. to move focus to it. */
  onNavigate: () => void;
  /** Link to another page of the list; by default `?page=n` on the current path. */
  linkToPage?: (page: number) => To;
  /** History state kept when moving between pages, e.g. the target of the page's back link. */
  linkState?: unknown;
  /** One column (default) or, on wider screens, a two-column grid of cards. */
  layout?: 'stack' | 'grid';
  itemKey: (item: T) => number;
  renderItem: (item: T) => ReactNode;
}

/**
 * One page of a list loaded from the API, with its loading, error, empty and out-of-range
 * states and links to the other pages.
 */
export function PaginatedList<T>({
  state,
  loadingLabel,
  errorTitle,
  onRetry,
  emptyState,
  itemsNoun,
  icon,
  paginationLabel,
  onNavigate,
  linkToPage = pageLink,
  linkState,
  layout = 'stack',
  itemKey,
  renderItem,
}: PaginatedListProps<T>) {
  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label={loadingLabel} />;
    case 'error':
      return (
        <RetryAlert title={errorTitle} message={errorMessage(state.error)} onRetry={onRetry} />
      );
    case 'success': {
      const { items, page, pageSize, total } = state.data;
      if (total === 0) {
        return emptyState;
      }
      if (items.length === 0) {
        return (
          <EmptyState
            headingLevel="h3"
            icon={icon}
            title={`This page has no ${itemsNoun}`}
            description={`There are fewer ${itemsNoun} than this page number suggests.`}
            action={
              <ButtonLink
                to={linkToPage(1)}
                state={linkState}
                preventScrollReset
                onClick={onNavigate}
              >
                Go to the first page
              </ButtonLink>
            }
          />
        );
      }
      return (
        <>
          <ul className={cx(styles.list, layout === 'grid' && styles.grid)}>
            {items.map((item) => (
              <li key={itemKey(item)}>{renderItem(item)}</li>
            ))}
          </ul>
          <Pagination
            label={paginationLabel}
            page={page}
            pageCount={pageCount(total, pageSize)}
            linkTo={linkToPage}
            linkState={linkState}
            onNavigate={onNavigate}
          />
        </>
      );
    }
  }
}

function pageLink(page: number): To {
  return { search: page > 1 ? `?page=${page}` : '' };
}
