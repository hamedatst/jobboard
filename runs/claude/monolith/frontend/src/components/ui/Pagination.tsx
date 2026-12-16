import { Link, type To } from 'react-router';
import { classNames } from '../../lib/classNames';
import styles from './Pagination.module.css';

interface PaginationProps {
  page: number;
  totalPages: number;
  /** Where the link to the given page number points. */
  pageLink: (page: number) => To;
  /** Describes what is paginated, e.g. "Search results pages". */
  label: string;
}

/** Previous/next navigation between pages of a list. Hidden when there is only one page. */
export function Pagination({ page, totalPages, pageLink, label }: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }
  const hasPrevious = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav aria-label={label} className={styles.pagination}>
      {hasPrevious ? (
        <Link className={styles.link} to={pageLink(page - 1)} rel="prev" aria-label="Previous page">
          <span aria-hidden="true">←</span> Previous
        </Link>
      ) : (
        <span className={classNames(styles.link, styles.disabled)} aria-hidden="true">
          ← Previous
        </span>
      )}
      <p className={styles.position}>
        Page {page} of {totalPages}
      </p>
      {hasNext ? (
        <Link className={styles.link} to={pageLink(page + 1)} rel="next" aria-label="Next page">
          Next <span aria-hidden="true">→</span>
        </Link>
      ) : (
        <span className={classNames(styles.link, styles.disabled)} aria-hidden="true">
          Next →
        </span>
      )}
    </nav>
  );
}
