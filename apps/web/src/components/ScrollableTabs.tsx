import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useScrollEdges } from '../lib/useScrollEdges';
import styles from './ui.module.css';

/**
 * A horizontal tab row with a real scroll affordance. The chevron appears only
 * while tabs remain off screen and moves the strip by most of a viewport.
 */
export function ScrollableTabs({
  ariaLabel,
  className,
  children,
}: {
  ariaLabel: string;
  className?: string;
  children: ReactNode;
}) {
  const { ref, hasMore } = useScrollEdges<HTMLElement>();

  function showMore() {
    const element = ref.current;
    if (!element) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollBy({
      left: Math.max(160, Math.round(element.clientWidth * 0.7)),
      behavior: reduced ? 'auto' : 'smooth',
    });
  }

  return (
    <div className={styles.scrollTabs}>
      <nav ref={ref} className={className} aria-label={ariaLabel}>
        {children}
      </nav>
      {hasMore ? (
        <button
          type="button"
          className={styles.scrollTabsNext}
          onClick={showMore}
          aria-label="Show more tabs"
        >
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
