import { useCallback, useEffect, useState, type DependencyList } from 'react';
import { api, ApiError } from '../api/client';

interface ResourceState<T> {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
}

/**
 * Small read hook used for GET resources. It ignores late responses after an
 * unmount or dependency change, exposes a reload function, and sets a useful
 * error object for retry states. Writes stay in the page that owns the form.
 */
export function useApiResource<T>(
  path: string | null,
  deps: DependencyList = [],
): ResourceState<T> & { reload: () => void; setData: (value: T) => void } {
  const [state, setState] = useState<ResourceState<T>>({
    data: null,
    loading: Boolean(path),
    error: null,
  });
  const [version, setVersion] = useState(0);
  const [activePath, setActivePath] = useState(path);

  // Reset when the caller switches resources so stale content is never shown
  // under a new heading. The version is deliberately left unchanged: the fetch
  // effect below already depends on `path`, and resetting it here would fire a
  // second request on the same path change.
  useEffect(() => {
    if (path !== activePath) {
      setActivePath(path);
      setState({ data: null, loading: Boolean(path), error: null });
    }
  }, [path, activePath]);

  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null });
      return;
    }

    const controller = new AbortController();
    let alive = true;
    setState((previous) => ({ ...previous, loading: true, error: null }));

    api
      .get<T>(path, controller.signal)
      .then((data) => {
        if (alive) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!alive || controller.signal.aborted) return;
        const apiError =
          error instanceof ApiError
            ? error
            : new ApiError(0, 'NETWORK_ERROR', 'The community could not be reached.');
        setState({ data: null, loading: false, error: apiError });
      });

    return () => {
      alive = false;
      controller.abort();
    };
    // `deps` is intentionally spread: callers use it to refetch on route/filter
    // changes while `version` handles explicit manual reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version, ...deps]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const setData = useCallback((value: T) => setState({ data: value, loading: false, error: null }), []);

  // Until the reset effect above runs, derive the public view from `path` so a
  // render with a brand-new path never paints the previous resource's data.
  const current = path === activePath;
  return {
    data: current ? state.data : null,
    loading: current ? state.loading : Boolean(path),
    error: current ? state.error : null,
    reload,
    setData,
  };
}
