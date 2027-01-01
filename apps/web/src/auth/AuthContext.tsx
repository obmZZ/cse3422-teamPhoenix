import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CurrentUser } from '@qonnect/shared';
import { api, ApiError } from '../api/client';

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  /** Set when a transient failure prevents confirming the session. */
  sessionError: string | null;
  retrying: boolean;
  login: (email: string, password: string) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  setUser: (user: CurrentUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Session state lives in one place. The server cookie is the source of truth;
 * this context mirrors it and refreshes after profile or admin changes.
 *
 * A confirmed 401 means guest. A network/5xx failure is different: it must not
 * discard a signed-in student's UI state or bounce them to the login screen.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const requestSequence = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestSequence.current;
    try {
      const response = await api.get<{ user: CurrentUser }>('/auth/me');
      if (requestId !== requestSequence.current) return;
      setUser(response.user);
      setSessionError(null);
    } catch (error) {
      if (requestId !== requestSequence.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setSessionError(null);
      } else {
        console.warn('Session check failed', error);
        setSessionError(
          'We could not confirm your session. Your browser may be offline, or the community service may be briefly unavailable.',
        );
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, []);

  const retry = useCallback(async () => {
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  }, [refresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Re-check when a tab becomes visible again; an admin may have approved the
  // account while the member was reading in another window.
  useEffect(() => {
    let lastCheck = Date.now();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60_000) {
        lastCheck = Date.now();
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    // Invalidate any session check that started before this login so it cannot
    // overwrite the freshly signed-in user with a stale guest response.
    requestSequence.current += 1;
    const response = await api.post<{ user: CurrentUser }>('/auth/login', { email, password });
    setUser(response.user);
    setSessionError(null);
    setLoading(false);
    return response.user;
  }, []);

  const logout = useCallback(async () => {
    requestSequence.current += 1;
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      setSessionError(null);
      setLoading(false);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, sessionError, retrying, login, logout, refresh, retry, setUser }),
    [user, loading, sessionError, retrying, login, logout, refresh, retry],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
