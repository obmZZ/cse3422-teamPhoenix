import { Navigate, Outlet, useLocation } from 'react-router';
import { RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Spinner } from '../components/ui';

/** Full-page session check used before protected routes resolve. */
export function SessionLoading() {
  return (
    <div className="sessionLoading" role="status" aria-label="Checking your session">
      <Spinner label="Checking your session" />
    </div>
  );
}

function SessionUnavailable({ retrying }: { retrying: boolean }) {
  const { retry } = useAuth();
  return (
    <div className="sessionLoading">
      <div className="accessDenied">
        <WifiOff size={26} aria-hidden="true" />
        <h1>We can’t confirm your session</h1>
        <p>
          The community service could not be reached. Public pages may still be available; try
          again before opening your account area.
        </p>
        <button
          type="button"
          className="sessionRetry"
          onClick={() => void retry()}
          disabled={retrying}
        >
          <RefreshCw size={15} aria-hidden="true" />
          {retrying ? 'Checking…' : 'Try again'}
        </button>
      </div>
    </div>
  );
}

function loginTarget(pathname: string, search: string): string {
  return `/login?next=${encodeURIComponent(`${pathname}${search}`)}`;
}

/** Shared guard state so protected routes agree about loading/errors/guests. */
function useProtectedRouteState() {
  const auth = useAuth();
  return {
    ...auth,
    ready: !auth.loading,
    unavailable: !auth.loading && Boolean(auth.sessionError) && !auth.user,
  };
}

export function RequireAuth() {
  const { user, ready, unavailable, retrying } = useProtectedRouteState();
  const location = useLocation();

  if (!ready) return <SessionLoading />;
  if (unavailable) return <SessionUnavailable retrying={retrying} />;
  if (!user) return <Navigate to={loginTarget(location.pathname, location.search)} replace />;
  return <Outlet />;
}

/**
 * Participation routes require an active, verified account. Pending members
 * are sent to the status page, never left with a form the server will reject.
 */
export function RequireParticipant() {
  const { user, ready, unavailable, retrying } = useProtectedRouteState();
  const location = useLocation();

  if (!ready) return <SessionLoading />;
  if (unavailable) return <SessionUnavailable retrying={retrying} />;
  if (!user) return <Navigate to={loginTarget(location.pathname, location.search)} replace />;
  if (!user.permissions.canParticipate) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

export function RequireModerator() {
  const { user, ready, unavailable, retrying } = useProtectedRouteState();
  const location = useLocation();

  if (!ready) return <SessionLoading />;
  if (unavailable) return <SessionUnavailable retrying={retrying} />;
  if (!user) return <Navigate to={loginTarget(location.pathname, location.search)} replace />;
  if (!user.permissions.canModerate) {
    return (
      <div className="sessionLoading">
        <div className="accessDenied">
          <ShieldAlert size={26} aria-hidden="true" />
          <h1>Moderation access required</h1>
          <p>This area is limited to Qonnect moderators and administrators.</p>
        </div>
      </div>
    );
  }
  return <Outlet />;
}
