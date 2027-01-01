import { Link, useLocation } from 'react-router';
import { ArrowLeft, Compass, House, LibraryBig } from 'lucide-react';
import { usePageTitle } from '../lib/hooks';
import styles from './NotFoundPage.module.css';

/**
 * A missing page is treated like a missing shelf mark in a library: state the
 * fact plainly and offer the nearest useful routes back into the collection.
 */
export function NotFoundPage() {
  usePageTitle('Page not found');
  const location = useLocation();

  return (
    <div className={styles.page}>
      <p className={styles.code}>404</p>
      <div className={styles.copy}>
        <p className={styles.eyebrow}>Outside the catalogue</p>
        <h1 className={styles.title}>This page slipped out of the archive.</h1>
        <p className={styles.lede}>
          No published page lives at <code>{location.pathname}</code>. The post
          may have been removed, or the address may have a typo.
        </p>
        <div className={styles.actions}>
          <Link to="/feed" className={styles.primary}>
            <House size={15} aria-hidden="true" />
            Go to the feed
          </Link>
          <Link to="/explore" className={styles.secondary}>
            <Compass size={15} aria-hidden="true" />
            Search Qonnect
          </Link>
        </div>
      </div>

      <aside className={styles.aside}>
        <p className={styles.asideTitle}>Useful doors</p>
        <Link to="/subjects">
          <LibraryBig size={15} aria-hidden="true" />
          Browse every subject
        </Link>
        <Link to="/">
          <ArrowLeft size={15} aria-hidden="true" />
          Return to the front page
        </Link>
      </aside>
    </div>
  );
}
