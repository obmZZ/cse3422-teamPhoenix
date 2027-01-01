/** Presentation helpers shared across the interface. */

/** Compact relative time that remains readable for academic archive content. */
export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'recently';
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));

  if (seconds < 45) return 'just now';
  if (seconds < 90) return '1 min ago';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 5400) return '1 hr ago';
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} hrs ago`;
  if (seconds < 172_800) return 'yesterday';
  if (seconds < 604_800) return `${Math.round(seconds / 86_400)} days ago`;

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(new Date(iso));
}

/** Full date for detail metadata and moderation records. */
export function fullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-GB', { notation: value > 9999 ? 'compact' : 'standard' }).format(
    value,
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** Mask the local part of an address for account-delivery screens. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.trim().split('@');
  if (!domain) return 'your university email';
  const visible = local.slice(0, 1);
  return `${visible}${'•'.repeat(Math.max(2, Math.min(6, local.length - 1)))}@${domain}`;
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}

/** Human labels for roles used in badges and admin screens. */
export const ROLE_LABEL = {
  student: 'Student',
  faculty: 'Faculty',
  moderator: 'Moderator',
  admin: 'Administrator',
} as const;

export const ACCOUNT_STATUS_LABEL = {
  pending_email_verification: 'Email pending',
  pending_student_id_review: 'ID review',
  active: 'Verified student',
  rejected: 'Verification rejected',
  suspended: 'Suspended',
} as const;

export const REPORT_REASON_COPY = {
  spam: 'Spam or advertising',
  harassment: 'Harassment or hate',
  misleading: 'Unsafe or misleading academic answer',
  duplicate: 'Duplicate content',
  inappropriate: 'Inappropriate content',
  privacy: 'Exposes private information',
  other: 'Something else',
} as const;

export const CONTENT_STATUS_LABEL = {
  published: 'Published',
  hidden: 'Hidden',
  removed: 'Removed',
} as const;
