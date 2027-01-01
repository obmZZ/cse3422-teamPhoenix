import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '../components/Logo';
import styles from './AuthShell.module.css';

/**
 * Onboarding screens share a split editorial layout: context on the left,
 * a focused form on the right. The layout collapses to a single column on
 * tablets so the form always gets the full available width.
 */
export function AuthShell({
  eyebrow,
  title,
  lede,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Logo />
        <Link to="/" className={styles.back}>
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Qonnect
        </Link>
      </header>

      <main className={styles.main}>
        <aside className={styles.aside}>
          <p className={styles.asideEyebrow}>UIU academic community</p>
          <h2 className={styles.asideTitle}>
            A quieter place to <em>learn out loud.</em>
          </h2>
          <p className={styles.asideBody}>
            Ask a question at midnight. Share the diagram that finally made a
            concept click. Help another student see the step they missed.
          </p>
          <ul className={styles.signals}>
            <li>
              <span className={styles.signalNumber}>01</span>
              <span>
                <strong>University-verified</strong>
                UIU email and student ID, reviewed before participation.
              </span>
            </li>
            <li>
              <span className={styles.signalNumber}>02</span>
              <span>
                <strong>Answers, not noise</strong>
                Structured answers with accepted and faculty-verified signals.
              </span>
            </li>
            <li>
              <span className={styles.signalNumber}>03</span>
              <span>
                <strong>Built for study</strong>
                Comfortable long-form reading with images, code, and Bangla support.
              </span>
            </li>
          </ul>
          <p className={styles.asideFootnote}>
            Qonnect is currently open to United International University students.
            Student IDs are never shown publicly.
          </p>
        </aside>

        <section className={styles.panel} aria-labelledby="auth-title">
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h1 id="auth-title" className={styles.title}>
            {title}
          </h1>
          <p className={styles.lede}>{lede}</p>
          <div className={styles.content}>{children}</div>
          {footer ? <div className={styles.footer}>{footer}</div> : null}
        </section>
      </main>
    </div>
  );
}
