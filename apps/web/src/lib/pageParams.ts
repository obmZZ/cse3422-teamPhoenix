import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { MAX_PAGE } from '@qonnect/shared';

/** Parse a URL page without allowing NaN, fractions, or unbounded values. */
export function readPageParam(value: string | null): number {
  const parsed = Number(value ?? 1);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(MAX_PAGE, Math.max(1, Math.floor(parsed)));
}

/**
 * If a shared/stale URL points past the last real page, replace it with the
 * last valid page instead of showing a misleading empty feed.
 */
export function useClampPage(page: number, totalPages: number | undefined): void {
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    if (!totalPages) return;
    const target = Math.min(page, Math.max(1, totalPages));
    if (target === page) return;
    const next = new URLSearchParams(params);
    if (target === 1) next.delete('page');
    else next.set('page', String(target));
    setParams(next, { replace: true });
  }, [page, totalPages, params, setParams]);
}
