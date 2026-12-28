import { Link } from 'react-router';

import { classNames } from '../../utils/classNames';
import { pageCount, pageWindow } from './pageWindow';
import styles from './Pagination.module.css';

interface PaginationProps {
  /** Names the navigation landmark, e.g. "Search results pages". */
  label: string;
  page: number;
  pageSize: number;
  total: number;
  /** The URL of a page. */
  pathForPage: (page: number) => string;
}

/**
 * Links to the previous, next and nearby pages of a paginated list. The
 * current page is marked with `aria-current`. Nothing is rendered when all
 * records fit on one page.
 */
export function Pagination({ label, page, pageSize, total, pathForPage }: PaginationProps) {
  const totalPages = pageCount(total, pageSize);
  if (totalPages <= 1 && page <= 1) {
    return null;
  }

  return (
    <nav aria-label={label} className={styles.pagination}>
      <ul className={styles.list}>
        {page > 1 && (
          <li>
            <Link
              to={pathForPage(Math.min(page - 1, totalPages))}
              className={classNames(styles.link, styles.step)}
              aria-label="Previous page"
            >
              <span aria-hidden="true">‹</span> Previous
            </Link>
          </li>
        )}
        {pageWindow(page, totalPages).map((item, index) =>
          item === 'gap' ? (
            // A gap has no identity of its own; its position in the list is stable.
            <li key={`gap-${String(index)}`} className={styles.gap} aria-hidden="true">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                to={pathForPage(item)}
                className={styles.link}
                aria-label={`Page ${String(item)}`}
                aria-current={item === page ? 'page' : undefined}
              >
                {item}
              </Link>
            </li>
          ),
        )}
        {page < totalPages && (
          <li>
            <Link
              to={pathForPage(page + 1)}
              className={classNames(styles.link, styles.step)}
              aria-label="Next page"
            >
              Next <span aria-hidden="true">›</span>
            </Link>
          </li>
        )}
      </ul>
    </nav>
  );
}
