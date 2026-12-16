import styles from "./PaginationControls.module.css";

interface PaginationControlsProps {
  page: number;
  pageSize: number;
  total: number;
  ariaLabel: string;
  onPageChange: (nextPage: number) => void;
}

export function PaginationControls({
  page,
  pageSize,
  total,
  ariaLabel,
  onPageChange,
}: PaginationControlsProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) {
    return null;
  }

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);

  return (
    <nav className={styles.nav} aria-label={ariaLabel}>
      <p className={styles.summary}>
        Showing {startItem}–{endItem} of {total}
      </p>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.button}
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          Previous
        </button>

        <span className={styles.pageLabel}>
          Page {page} of {totalPages}
        </span>

        <button
          type="button"
          className={styles.button}
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
