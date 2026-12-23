import { Link, type To } from 'react-router';

import { cx } from '../../utils/classNames';
import { paginationItems } from '../../utils/pagination';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';
import styles from './Pagination.module.css';

interface PaginationProps {
  page: number;
  pageCount: number;
  /** Link target of a page, e.g. the current URL with `?page=n`. */
  linkTo: (page: number) => To;
  /** Accessible name of the navigation landmark. */
  label: string;
  /**
   * Called when the user follows one of the links, e.g. to move focus to the list. When set,
   * the scroll position is left to this handler instead of returning to the top of the page.
   */
  onNavigate?: () => void;
}

/**
 * Links to the previous, next and nearby pages. The current page is marked with
 * `aria-current`; on narrow screens the page numbers collapse into "Page n of m".
 */
export function Pagination({ page, pageCount, linkTo, label, onNavigate }: PaginationProps) {
  if (pageCount <= 1) {
    return null;
  }
  return (
    <nav aria-label={label} className={styles.pagination}>
      <ul className={styles.list}>
        <li>
          {page > 1 ? (
            <Link
              to={linkTo(page - 1)}
              className={cx(styles.link, styles.step)}
              aria-label="Previous page"
              preventScrollReset={onNavigate !== undefined}
              onClick={onNavigate}
            >
              <ChevronLeftIcon className={styles.icon} />
              Previous
            </Link>
          ) : (
            <span className={cx(styles.link, styles.step, styles.unavailable)} aria-hidden="true">
              <ChevronLeftIcon className={styles.icon} />
              Previous
            </span>
          )}
        </li>
        {paginationItems(page, pageCount).map((item, index) =>
          item === 'gap' ? (
            <li key={`gap-${index}`} className={styles.number} aria-hidden="true">
              <span className={styles.gap}>…</span>
            </li>
          ) : (
            <li key={item} className={styles.number}>
              <Link
                to={linkTo(item)}
                className={cx(styles.link, item === page && styles.current)}
                aria-label={`Page ${item}`}
                aria-current={item === page ? 'page' : undefined}
                preventScrollReset={onNavigate !== undefined}
                onClick={onNavigate}
              >
                {item}
              </Link>
            </li>
          ),
        )}
        <li className={styles.summary}>
          Page {page} of {pageCount}
        </li>
        <li>
          {page < pageCount ? (
            <Link
              to={linkTo(page + 1)}
              className={cx(styles.link, styles.step)}
              aria-label="Next page"
              preventScrollReset={onNavigate !== undefined}
              onClick={onNavigate}
            >
              Next
              <ChevronRightIcon className={styles.icon} />
            </Link>
          ) : (
            <span className={cx(styles.link, styles.step, styles.unavailable)} aria-hidden="true">
              Next
              <ChevronRightIcon className={styles.icon} />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
