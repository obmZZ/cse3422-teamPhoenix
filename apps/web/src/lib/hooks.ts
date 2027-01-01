import { useEffect } from 'react';
import type { AcademicStructure } from '@qonnect/shared';
import { useApiResource } from './useApiResource';

/** Academic structure is small and reused by several screens; one hook keeps calls consistent. */
export function useAcademicStructure() {
  return useApiResource<AcademicStructure>('/academic/structure');
}

/** Set a descriptive browser title without leaking private route state. */
export function usePageTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · Qonnect`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
