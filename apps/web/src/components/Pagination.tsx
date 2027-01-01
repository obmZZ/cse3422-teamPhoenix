import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../lib/format';
import styles from './Pagination.module.css';

/** Compact pagination for real, server-paginated feeds. */
export function Pagination({
  page,
  totalPages,
  total,
  noun = 'posts',
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  noun?: string;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) {
    return <p className={styles.single}>{formatNumber(total)} {noun}</p>;
  }

  return (
    <nav className={styles.nav} aria-label="Pagination">
      <button
        type="button"
        className={styles.button}
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
      >
        <ChevronLeft size={15} aria-hidden="true" />
        Previous
      </button>
      <span className={styles.status}>
        Page {page} of {totalPages}
        <span className={styles.total}> · {formatNumber(total)} {noun}</span>
      </span>
      <button
        type="button"
        className={styles.button}
        onClick={() => onPage(page + 1)}
        disabled={page >= totalPages}
      >
        Next
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </nav>
  );
}
