import { Link } from 'react-router';
import styles from './Logo.module.css';

/**
 * The wordmark is set in the editorial serif with a single ink mark. It is
 * deliberately text-based so it stays crisp and accessible at every size.
 */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={styles.logo} aria-label="Qonnect home">
      <span className={styles.mark} aria-hidden="true">
        Q
      </span>
      <span className={compact ? styles.wordCompact : styles.word}>onnect</span>
      <span className={styles.dot} aria-hidden="true" />
    </Link>
  );
}
