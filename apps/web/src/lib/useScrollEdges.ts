import { useEffect, useRef, useState } from 'react';

/**
 * Reports whether a horizontal strip still has content to its right. Used to
 * reveal a scroll-forward control on tab rows so hidden tabs stay discoverable
 * without a permanent scrollbar.
 */
export function useScrollEdges<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const update = () => {
      const remaining = element.scrollWidth - element.clientWidth - element.scrollLeft;
      setHasMore(remaining > 2);
    };

    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, []);

  return { ref, hasMore };
}
