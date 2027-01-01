import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { Bell, PenLine, Search, X } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Avatar } from './ui';
import { initials } from '../lib/format';
import { Logo } from './Logo';
import styles from './SiteHeader.module.css';

interface SiteHeaderProps {
  /** Marketing headers carry public navigation; app headers carry search + account. */
  variant?: 'app' | 'marketing';
}

/**
 * One shared header across the public site and the signed-in application.
 * Search is a real form that updates the Explore URL, so results are shareable
 * and browser back/forward works as expected.
 */
export function SiteHeader({ variant = 'app' }: SiteHeaderProps) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const isMarketing = variant === 'marketing';

  // Keep the field in sync when a user follows a shared Explore link or uses
  // browser history while the header remains mounted.
  useEffect(() => {
    if (location.pathname === '/explore') {
      setQuery(new URLSearchParams(location.search).get('q') ?? '');
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    setMobileSearchOpen(false);
  }, [location.pathname]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
  }

  const searchForm = (
    <form className={styles.search} role="search" onSubmit={submitSearch}>
      <Search size={15} aria-hidden="true" />
      <label className="srOnly" htmlFor={`site-search-${variant}`}>
        Search Qonnect
      </label>
      <input
        id={`site-search-${variant}`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search questions, subjects, people"
        autoComplete="off"
      />
      {query ? (
        <button
          type="button"
          className={styles.clear}
          onClick={() => setQuery('')}
          aria-label="Clear search"
        >
          <X size={13} />
        </button>
      ) : null}
    </form>
  );

  const marketingLinks = (
    <>
      <NavLink to="/explore">Explore</NavLink>
      <NavLink to="/subjects">Subjects</NavLink>
      <a href="#how-it-works">How it works</a>
      <a href="#trust">Trust signals</a>
    </>
  );

  return (
    <header className={isMarketing ? `${styles.header} ${styles.marketing}` : styles.header}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Logo />
          {!isMarketing ? <span className={styles.context}>UIU academic community</span> : null}
        </div>

        {isMarketing ? (
          <nav className={styles.marketingNav} aria-label="Primary">
            {marketingLinks}
          </nav>
        ) : (
          <div className={styles.desktopSearch}>{searchForm}</div>
        )}

        <div className={styles.actions}>
          {!isMarketing ? (
            <button
              type="button"
              className={styles.iconAction}
              onClick={() => setMobileSearchOpen((open) => !open)}
              aria-label={mobileSearchOpen ? 'Close search' : 'Search Qonnect'}
              aria-expanded={mobileSearchOpen}
            >
              <Search size={18} />
            </button>
          ) : null}

          {user ? (
            <>
              <Link to="/new" className={styles.create} aria-label="Write a post">
                <PenLine size={15} aria-hidden="true" />
                <span>Write a post</span>
              </Link>
              <Link
                to="/notifications"
                className={styles.iconAction}
                aria-label={
                  user.unreadNotifications > 0
                    ? `Notifications, ${user.unreadNotifications} unread`
                    : 'Notifications'
                }
              >
                <Bell size={18} />
                {user.unreadNotifications > 0 ? (
                  <span className={styles.unreadDot} aria-hidden="true" />
                ) : null}
              </Link>
              <Link
                to={`/u/${user.handle}`}
                className={styles.avatarLink}
                aria-label={`${initials(user.displayName)}, ${user.displayName} — your profile`}
              >
                <Avatar name={user.displayName} size="sm" />
              </Link>
            </>
          ) : loading ? (
            <span className={styles.loadingDot} role="status" aria-label="Checking session" />
          ) : (
            <>
              <Link to="/login" className={styles.signIn}>
                Sign in
              </Link>
              <Link to="/register" className={styles.join}>
                Join Qonnect
              </Link>
            </>
          )}
        </div>
      </div>

      {isMarketing ? (
        <nav className={styles.marketingSubnav} aria-label="Primary">
          {marketingLinks}
        </nav>
      ) : null}

      {!isMarketing && mobileSearchOpen ? (
        <div className={styles.mobileSearchRow}>{searchForm}</div>
      ) : null}
    </header>
  );
}
