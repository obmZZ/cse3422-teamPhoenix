import { lazy, Suspense, useEffect, useRef } from 'react';
import { Route, Routes, useLocation, useParams } from 'react-router';
import { AppLayout } from './layout/AppLayout';
import { RequireAuth, RequireModerator, RequireParticipant } from './auth/guards';
import { LandingPage } from './pages/LandingPage';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { Spinner } from './components/ui';

/**
 * Route-level splitting keeps the public landing page and app shell small.
 * Each page still owns its loading/error states once mounted; the Suspense
 * fallback only covers the short chunk download window.
 */
const FeedPage = lazy(() => import('./pages/FeedPage').then((m) => ({ default: m.FeedPage })));
const ExplorePage = lazy(() =>
  import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })),
);
const SubjectsPage = lazy(() =>
  import('./pages/SubjectsPage').then((m) => ({ default: m.SubjectsPage })),
);
const SubjectPage = lazy(() =>
  import('./pages/SubjectPage').then((m) => ({ default: m.SubjectPage })),
);
const PostPage = lazy(() => import('./pages/PostPage').then((m) => ({ default: m.PostPage })));
const ComposerPage = lazy(() =>
  import('./pages/ComposerPage').then((m) => ({ default: m.ComposerPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const OnboardingPage = lazy(() =>
  import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

/**
 * Reset the reading position whenever the route changes. On subsequent
 * navigations, focus moves to the main region so keyboard and screen-reader
 * users begin at the new page rather than in the old page's tail.
 */
function RouteReset() {
  const location = useLocation();
  const firstRender = useRef(true);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const main = document.getElementById('main-content');
    main?.focus({ preventScroll: true });
  }, [location.pathname]);

  return null;
}

/** Remount the composer when moving between "new" and a specific edit route. */
function ComposerRoute() {
  const { id } = useParams<{ id: string }>();
  return <ComposerPage key={id ?? 'new'} />;
}

function RouteFallback() {
  return (
    <div className="routeFallback">
      <Spinner label="Loading page" />
    </div>
  );
}

function AppRoutes() {
  const location = useLocation();
  return (
    <AppErrorBoundary key={location.pathname}>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public editorial entry point; owns its marketing header. */}
          <Route path="/" element={<LandingPage />} />

          {/* Account entry flows use the split AuthShell rather than the app rail. */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Signed-in product area with the persistent reading-room shell. */}
          <Route element={<AppLayout />}>
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/subjects" element={<SubjectsPage />} />
            <Route path="/subjects/:slug" element={<SubjectPage />} />
            <Route path="/posts/:id" element={<PostPage />} />
            <Route path="/u/:handle" element={<ProfilePage />} />

            <Route element={<RequireAuth />}>
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/onboarding" element={<OnboardingPage />} />
            </Route>

            <Route element={<RequireParticipant />}>
              <Route path="/new" element={<ComposerRoute />} />
              <Route path="/posts/:id/edit" element={<ComposerRoute />} />
            </Route>

            <Route element={<RequireModerator />}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </AppErrorBoundary>
  );
}

export function App() {
  return (
    <>
      <RouteReset />
      <AppRoutes />
    </>
  );
}
