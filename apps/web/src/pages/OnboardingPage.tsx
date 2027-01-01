import { useState } from 'react';
import { Link } from 'react-router';
import {
  BadgeCheck,
  Check,
  Circle,
  Clock3,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { ACCOUNT_STATUS_META } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { usePageTitle } from '../lib/hooks';
import { Badge, PageHeader, RoleBadge } from '../components/ui';
import { fullDate } from '../lib/format';
import { useCooldown } from '../lib/useCooldown';
import styles from './OnboardingPage.module.css';

/**
 * One honest status page for every onboarding state. It uses the same account
 * metadata the API enforces against, and never implies that email verification
 * alone grants posting permissions.
 */
export function OnboardingPage() {
  usePageTitle('Account status');
  const { user, refresh, logout } = useAuth();
  const [resending, setResending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const cooldown = useCooldown();

  if (!user) return null;

  const meta = ACCOUNT_STATUS_META[user.accountStatus];
  const emailDone = user.emailVerified;
  const idReviewed = ['active', 'rejected', 'suspended'].includes(user.accountStatus);
  const active = user.accountStatus === 'active';

  async function resendVerification() {
    setResending(true);
    setError(null);
    setNote(null);
    try {
      const response = await api.post<{
        message: string;
        retryAfterSeconds?: number;
        devVerificationUrl?: string;
      }>('/auth/resend-verification', { email: user?.email });
      setNote(response.message);
      if (response.devVerificationUrl) setDevUrl(response.devVerificationUrl);
      cooldown.start(response.retryAfterSeconds ?? 60);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'The confirmation email could not be sent just now.',
      );
    } finally {
      setResending(false);
    }
  }

  async function refreshStatus() {
    setRefreshing(true);
    await refresh();
    window.setTimeout(() => setRefreshing(false), 400);
  }

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Your Qonnect account"
        title="Verification status"
        lede="Qonnect separates email ownership from student ID verification. Here is exactly where your account stands."
        actions={
          <button
            type="button"
            className={styles.refresh}
            onClick={() => void refreshStatus()}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? styles.spinning : undefined} aria-hidden="true" />
            {refreshing ? 'Refreshing…' : 'Refresh status'}
          </button>
        }
      />

      <div className={`${styles.statusCard} ${styles[meta.tone]}`} role="status">
        <div className={styles.statusMark} aria-hidden="true">
          {active ? <BadgeCheck size={24} /> : <Clock3 size={24} />}
        </div>
        <div className={styles.statusCopy}>
          <p className={styles.statusEyebrow}>Current state</p>
          <h2>{meta.label}</h2>
          <p>{meta.description}</p>
        </div>
        <Badge tone={meta.tone === 'info' ? 'accent' : meta.tone}>
          {user.permissions.canParticipate ? 'Can participate' : 'Read-only'}
        </Badge>
      </div>

      <div className={styles.layout}>
        <section className={styles.mainCard} aria-labelledby="timeline-title">
          <h2 id="timeline-title" className={styles.cardTitle}>
            Your verification path
          </h2>
          <ol className={styles.timeline}>
            <li className={styles.done}>
              <span className={styles.timelineDot}>
                <Check size={13} aria-hidden="true" />
              </span>
              <div>
                <h3>Account created</h3>
                <p>Your private student ID was attached to this account.</p>
              </div>
              <span className={styles.timelineDate}>{fullDate(user.joinedAt)}</span>
            </li>
            <li className={emailDone ? styles.done : styles.current}>
              <span className={styles.timelineDot}>
                {emailDone ? <Check size={13} aria-hidden="true" /> : <Circle size={9} fill="currentColor" />}
              </span>
              <div>
                <h3>University email confirmed</h3>
                <p>
                  {emailDone
                    ? `Control of ${user.email} has been confirmed.`
                    : 'Open the newest verification link sent to your UIU inbox.'}
                </p>
                {!emailDone ? (
                  <div className={styles.inlineActions}>
                    <button
                      type="button"
                      onClick={() => void resendVerification()}
                      disabled={resending || cooldown.active}
                    >
                      {resending
                        ? 'Requesting…'
                        : cooldown.active
                          ? `Resend available in ${cooldown.seconds}s`
                          : 'Resend confirmation email'}
                    </button>
                    <Link to="/verify-email">Confirm a link</Link>
                  </div>
                ) : null}
              </div>
              <span className={styles.timelineDate}>{emailDone ? 'Confirmed' : 'Action needed'}</span>
            </li>
            <li className={idReviewed ? (active ? styles.done : styles.rejected) : styles.current}>
              <span className={styles.timelineDot}>
                {active ? (
                  <Check size={13} aria-hidden="true" />
                ) : idReviewed ? (
                  <Circle size={9} fill="currentColor" />
                ) : (
                  <Circle size={9} fill="currentColor" />
                )}
              </span>
              <div>
                <h3>Student ID reviewed</h3>
                <p>
                  {active
                    ? 'An administrator approved your UIU student ID.'
                    : idReviewed
                      ? 'This review did not result in an active account.'
                      : 'A UIU administrator checks the ID against the account details you supplied.'}
                </p>
              </div>
              <span className={styles.timelineDate}>
                {active ? 'Approved' : idReviewed ? 'Not approved' : 'In review'}
              </span>
            </li>
            <li className={active ? styles.done : styles.pending}>
              <span className={styles.timelineDot}>
                {active ? <Check size={13} aria-hidden="true" /> : <Circle size={9} />}
              </span>
              <div>
                <h3>Community access</h3>
                <p>
                  {active
                    ? 'You can post, answer, comment, upvote, evaluate answers, and report content.'
                    : 'Posting, voting, answering, and reporting unlock after student ID approval.'}
                </p>
                {active ? (
                  <div className={styles.inlineActions}>
                    <Link to="/new">Write a post</Link>
                    <Link to="/feed">Open the feed</Link>
                  </div>
                ) : (
                  <div className={styles.inlineActions}>
                    <Link to="/feed">Browse the feed</Link>
                    <Link to="/subjects">Explore subjects</Link>
                  </div>
                )}
              </div>
              <span className={styles.timelineDate}>{active ? 'Unlocked' : 'Locked'}</span>
            </li>
          </ol>

          {note ? (
            <p className={styles.notice} role="status">
              {note}
            </p>
          ) : null}
          {devUrl ? (
            <div className={styles.devBox}>
              <strong>Development-only link</strong>
              This link is returned only because development email links are
              enabled.{' '}
              <a href={devUrl}>Open the fresh verification link</a>
            </div>
          ) : null}
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}

          {user.accountStatus === 'rejected' || user.accountStatus === 'suspended' ? (
            <div className={styles.contactBox}>
              <ShieldCheck size={18} aria-hidden="true" />
              <div>
                <h3>What to do now</h3>
                <p>
                  Contact the Qonnect administrator who reviewed your account
                  through your university channel. For privacy, specific review
                  notes are not displayed here.
                </p>
              </div>
            </div>
          ) : null}
        </section>

        <aside className={styles.aside}>
          <section className={styles.sideCard}>
            <h2 className={styles.sideTitle}>Your record</h2>
            <dl className={styles.details}>
              <div>
                <dt>
                  <UserRound size={13} aria-hidden="true" /> Name
                </dt>
                <dd>{user.displayName}</dd>
              </div>
              <div>
                <dt>
                  <MailCheck size={13} aria-hidden="true" /> Email
                </dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Student ID</dt>
                <dd>
                  {user.studentId ?? 'Not provided'}
                  <span className={styles.private}>Visible only to you and admins</span>
                </dd>
              </div>
              <div>
                <dt>Department</dt>
                <dd>{user.department ? `${user.department.code} — ${user.department.name}` : 'Not set'}</dd>
              </div>
              <div>
                <dt>Session</dt>
                <dd>{user.academicSession?.name ?? 'Not set'}</dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>
                  <RoleBadge role={user.role} facultyStatus={user.facultyStatus} />
                  {user.role === 'student' ? <span>Student</span> : null}
                </dd>
              </div>
            </dl>
            <Link to="/settings" className={styles.sideLink}>
              Edit your profile
            </Link>
          </section>

          <section className={`${styles.sideCard} ${styles.quiet}`}>
            <h2 className={styles.sideTitle}>Privacy by default</h2>
            <p>
              Your student ID is never included in public profiles, posts,
              answers, comments, URLs, or analytics. It appears only in your own
              account view and the administrator review queue.
            </p>
            <p>
              Your university email address is also private. Public pages show
              your display name, handle, role, department, session, and
              contributions only.
            </p>
          </section>

          <button type="button" className={styles.signOut} onClick={() => void logout()}>
            Sign out of this device
          </button>
        </aside>
      </div>
    </div>
  );
}
