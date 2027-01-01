import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { AlertCircle, ArrowUpRight } from 'lucide-react';
import type { FacultyStatus, UserRole } from '@qonnect/shared';
import { initials, ROLE_LABEL } from '../lib/format';
import styles from './ui.module.css';

/* ── Identity ─────────────────────────────────────────────────────────────── */

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const AVATAR_TONES = ['toneClay', 'toneSlate', 'toneSage', 'toneGold'] as const;

function toneFor(name: string): string {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) % 997;
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? 'toneSlate';
}

/** Initials avatar with a deterministic, muted academic palette. */
export function Avatar({
  name,
  size = 'md',
  className = '',
}: {
  name: string;
  size?: AvatarSize;
  className?: string;
}) {
  return (
    <span
      className={`${styles.avatar} ${styles[`avatar_${size}`]} ${styles[toneFor(name)]} ${className}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function RoleBadge({
  role,
  facultyStatus = 'none',
}: {
  role: UserRole;
  facultyStatus?: FacultyStatus;
}) {
  if (role === 'faculty' && facultyStatus === 'approved') {
    return <span className={`${styles.badge} ${styles.badgeSuccess}`}>Faculty</span>;
  }
  if (role === 'admin') {
    return <span className={`${styles.badge} ${styles.badgeInk}`}>Admin</span>;
  }
  if (role === 'moderator') {
    return <span className={`${styles.badge} ${styles.badgeAccent}`}>Moderator</span>;
  }
  return null;
}

export function Badge({
  children,
  tone = 'neutral',
  title,
  className = '',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'gold' | 'ink';
  title?: string;
  className?: string;
}) {
  return (
    <span
      className={`${styles.badge} ${styles[`badge_${tone}`]} ${className}`}
      title={title}
    >
      {children}
    </span>
  );
}

/* ── Page structure ───────────────────────────────────────────────────────── */

/** Editorial page masthead used consistently across primary destinations. */
export function PageHeader({
  eyebrow,
  title,
  lede,
  actions,
}: {
  eyebrow: string;
  title: string;
  lede?: string;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageHeaderCopy}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.pageTitle}>{title}</h1>
        {lede ? <p className={styles.pageLede}>{lede}</p> : null}
      </div>
      {actions ? <div className={styles.pageActions}>{actions}</div> : null}
    </header>
  );
}

/** Small section rule used inside the right contextual rail and forms. */
export function SectionLabel({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: 'default' | 'light';
}) {
  return (
    <p className={`${styles.sectionLabel} ${tone === 'light' ? styles.sectionLabelLight : ''}`}>
      {children}
    </p>
  );
}

/* ── States ───────────────────────────────────────────────────────────────── */

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span className={styles.spinnerWrap} role="status">
      <span className={styles.spinner} aria-hidden="true" />
      <span className="srOnly">{label}</span>
    </span>
  );
}

export function EmptyState({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body: string;
  action?: { to: string; label: string };
  icon?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyMark} aria-hidden="true">
        {icon ?? <ArrowUpRight size={20} />}
      </span>
      <h2 className={styles.emptyTitle}>{title}</h2>
      <p className={styles.emptyBody}>{body}</p>
      {action ? (
        <Link to={action.to} className={`${styles.button} ${styles.buttonSecondary} ${styles.buttonSmall}`}>
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className={styles.errorState} role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div>
        <p className={styles.errorTitle}>Something interrupted the page</p>
        <p className={styles.errorBody}>{message}</p>
        {onRetry ? (
          <button type="button" className={styles.textButton} onClick={onRetry}>
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Skeleton block that preserves layout while real content arrives. */
export function Skeleton({ height = 120 }: { height?: number }) {
  return <div className={styles.skeleton} style={{ height }} aria-hidden="true" />;
}

/* ── Forms ─────────────────────────────────────────────────────────────────- */

type DescribedControlProps = {
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  children?: ReactNode;
};

/**
 * Attach hint/error semantics to the native control inside a Field, including
 * controls wrapped by an adornment such as the password visibility button.
 */
function describeControl(node: ReactNode, describedBy: string, invalid: boolean): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    const element = child as ReactElement<DescribedControlProps>;
    const isNativeControl =
      typeof element.type === 'string' &&
      ['input', 'select', 'textarea'].includes(element.type);

    if (isNativeControl) {
      const existing = element.props['aria-describedby'];
      return cloneElement(element, {
        'aria-describedby': existing ? `${existing} ${describedBy}` : describedBy,
        'aria-invalid': invalid || element.props['aria-invalid'] ? true : undefined,
      });
    }

    if (element.props.children) {
      return cloneElement(element, {
        children: describeControl(element.props.children, describedBy, invalid),
      });
    }

    return child;
  });
}

/**
 * Field wraps a label, optional hint, and a server/client error. The hint and
 * error are linked to the control through aria-describedby so screen readers
 * announce them together with the field.
 */
export function Field({
  label,
  htmlFor,
  hint,
  hintBelow = false,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  /** Render guidance under the control so paired fields keep aligned controls. */
  hintBelow?: boolean;
  error?: string;
  children: ReactNode;
}) {
  const describedBy = [
    hint ? `${htmlFor}-hint` : null,
    error ? `${htmlFor}-error` : null,
  ]
    .filter(Boolean)
    .join(' ');

  const hintNode = hint ? (
    <p className={styles.hint} id={`${htmlFor}-hint`}>
      {hint}
    </p>
  ) : null;

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={htmlFor}>
        {label}
      </label>
      {hintBelow ? null : hintNode}
      {describedBy ? describeControl(children, describedBy, Boolean(error)) : children}
      {hintBelow ? hintNode : null}
      {error ? (
        <p className={styles.error} id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Compact author line reused by cards, answers, comments, and notifications. */
export function AuthorLine({
  author,
  meta,
  size = 'sm',
  linked = true,
}: {
  author: {
    handle: string;
    displayName: string;
    role: UserRole;
    facultyStatus: FacultyStatus;
  };
  meta?: ReactNode;
  size?: 'xs' | 'sm' | 'md';
  linked?: boolean;
}) {
  const name = linked ? (
    <Link to={`/u/${author.handle}`} className={styles.authorLink}>
      {author.displayName}
    </Link>
  ) : (
    <span className={styles.authorLink}>{author.displayName}</span>
  );

  return (
    <span className={styles.authorLine}>
      <Avatar name={author.displayName} size={size === 'md' ? 'md' : 'sm'} />
      <span className={styles.authorText}>
        <span className={styles.authorNameRow}>
          {name}
          <RoleBadge role={author.role} facultyStatus={author.facultyStatus} />
        </span>
        {meta ? <span className={styles.authorMeta}>{meta}</span> : null}
      </span>
    </span>
  );
}

/** Human-facing role label used where a badge is unnecessary. */
export function roleLabel(role: UserRole): string {
  return ROLE_LABEL[role];
}

export { styles as ui };
