import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import {
  Bell,
  Compass,
  House,
  LibraryBig,
  LogIn,
  LogOut,
  PenLine,
  Plus,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { ACCOUNT_STATUS_META } from '@qonnect/shared';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Avatar, RoleBadge } from '../components/ui';
import { SiteHeader } from '../components/SiteHeader';
import styles from './AppLayout.module.css';

const NAV_ITEMS = [
  { to: '/feed', label: 'Home feed', icon: House },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/subjects', label: 'Subjects', icon: LibraryBig },
] as const;

/**
 * The application shell mirrors a quiet reading room: navigation stays to the
 * side, the working column stays narrow, and mobile gets a purpose-built
 * bottom bar instead of a squeezed desktop sidebar.
 */
export function AppLayout() {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    notify('Signed out', { message: 'Your session has ended on this device.' });
    navigate('/');
  }

  return (
    <div className={styles.app}>
      <a className="skipLink" href="#main-content">
        Skip to content
      </a>
      <SiteHeader />

      {/*
       * Between the desktop rail and the mobile bottom bar, tablet widths get
       * one compact horizontal navigation row so primary destinations never
       * disappear.
       */}
      <nav className={styles.tabletNav} aria-label="Section navigation">
        <div className={styles.tabletNavInner}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  isActive ? `${styles.tabletLink} ${styles.tabletActive}` : styles.tabletLink
                }
              >
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                {item.label}
              </NavLink>
            );
          })}
          {user?.permissions.canModerate ? (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                isActive ? `${styles.tabletLink} ${styles.tabletActive}` : styles.tabletLink
              }
            >
              <ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" />
              Moderation
            </NavLink>
          ) : null}
        </div>
      </nav>

      <div className={styles.shell}>
        <aside className={styles.rail} aria-label="Community navigation">
          <Link to="/new" className={styles.compose}>
            <PenLine size={16} aria-hidden="true" />
            Write a post
          </Link>

          <nav className={styles.nav} aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    isActive ? `${styles.navLink} ${styles.active}` : styles.navLink
                  }
                >
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  {item.label}
                </NavLink>
              );
            })}
            {user ? (
              <NavLink
                to="/notifications"
                className={({ isActive }) =>
                  isActive ? `${styles.navLink} ${styles.active}` : styles.navLink
                }
              >
                <Bell size={18} strokeWidth={1.8} aria-hidden="true" />
                Notifications
                {user.unreadNotifications > 0 ? (
                  <span className={styles.count}>{user.unreadNotifications}</span>
                ) : null}
              </NavLink>
            ) : null}
            {user?.permissions.canModerate ? (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  isActive ? `${styles.navLink} ${styles.active}` : styles.navLink
                }
              >
                <ShieldCheck size={18} strokeWidth={1.8} aria-hidden="true" />
                Moderation
              </NavLink>
            ) : null}
          </nav>

          <div className={styles.railRule} />

          {user ? (
            <div className={styles.account}>
              <div className={styles.accountHead}>
                <Avatar name={user.displayName} size="md" />
                <div className={styles.accountText}>
                  <Link to={`/u/${user.handle}`} className={styles.accountName}>
                    {user.displayName}
                  </Link>
                  <span className={styles.accountHandle}>@{user.handle}</span>
                </div>
              </div>
              <div className={styles.accountMeta}>
                <RoleBadge role={user.role} facultyStatus={user.facultyStatus} />
                {user.department ? (
                  <span className={styles.department}>{user.department.code}</span>
                ) : null}
              </div>
              <div className={styles.accountLinks}>
                <Link to="/settings">
                  <Settings size={14} aria-hidden="true" />
                  Settings
                </Link>
                <button type="button" onClick={() => void handleLogout()}>
                  <LogOut size={14} aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.guestCard}>
              <p className={styles.guestEyebrow}>UIU students only</p>
              <p className={styles.guestTitle}>Join the academic conversation.</p>
              <p className={styles.guestBody}>
                Verify your university email and student ID to ask, answer, and
                upvote.
              </p>
              <Link to="/register" className={styles.guestJoin}>
                Create your account
              </Link>
              <Link to="/login" className={styles.guestSignIn}>
                <LogIn size={14} aria-hidden="true" />
                Already a member? Sign in
              </Link>
            </div>
          )}

          <p className={styles.railNote}>
            Qonnect is a student-led academic community for United International
            University.
          </p>
        </aside>

        <main id="main-content" className={styles.main} tabIndex={-1}>
          {user && user.accountStatus !== 'active' ? (
            <div
              className={`${styles.statusBanner} ${styles[ACCOUNT_STATUS_META[user.accountStatus].tone]}`}
              role="status"
            >
              <div>
                <p className={styles.statusTitle}>
                  {ACCOUNT_STATUS_META[user.accountStatus].label}
                </p>
                <p className={styles.statusBody}>
                  {ACCOUNT_STATUS_META[user.accountStatus].description}
                </p>
              </div>
              <Link to="/onboarding" className={styles.statusLink}>
                View status
              </Link>
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>

      <nav className={styles.mobileNav} aria-label="Mobile navigation">
        <NavLink
          to="/feed"
          className={({ isActive }) =>
            isActive ? `${styles.mobileLink} ${styles.mobileActive}` : styles.mobileLink
          }
        >
          <House size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/explore"
          className={({ isActive }) =>
            isActive ? `${styles.mobileLink} ${styles.mobileActive}` : styles.mobileLink
          }
        >
          <Compass size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Explore</span>
        </NavLink>
        <NavLink
          to="/new"
          className={({ isActive }) =>
            isActive ? `${styles.mobileCreate} ${styles.mobileCreateActive}` : styles.mobileCreate
          }
          aria-label="Write a post"
        >
          <Plus size={22} strokeWidth={2} aria-hidden="true" />
          <span>Write</span>
        </NavLink>
        <NavLink
          to="/subjects"
          className={({ isActive }) =>
            isActive ? `${styles.mobileLink} ${styles.mobileActive}` : styles.mobileLink
          }
        >
          <LibraryBig size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>Subjects</span>
        </NavLink>
        {user ? (
          <NavLink
            to="/notifications"
            className={({ isActive }) =>
              isActive ? `${styles.mobileLink} ${styles.mobileActive}` : styles.mobileLink
            }
          >
            <span className={styles.mobileIconWrap}>
              <Bell size={20} strokeWidth={1.8} aria-hidden="true" />
              {user.unreadNotifications > 0 ? (
                <span className={styles.mobileDot} aria-hidden="true" />
              ) : null}
            </span>
            <span>Alerts</span>
          </NavLink>
        ) : (
          <NavLink
            to="/login"
            className={({ isActive }) =>
              isActive ? `${styles.mobileLink} ${styles.mobileActive}` : styles.mobileLink
            }
          >
            <UserRound size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>Sign in</span>
          </NavLink>
        )}
      </nav>
    </div>
  );
}
