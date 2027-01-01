import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  BadgeCheck,
  Bell,
  CheckCheck,
  CheckCircle2,
  Flag,
  MessageCircle,
  MessagesSquare,
  ShieldCheck,
  ThumbsUp,
  UserCheck,
} from 'lucide-react';
import type { Notification, NotificationPage as NotificationPageData } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useApiResource } from '../lib/useApiResource';
import { usePageTitle } from '../lib/hooks';
import { useToast } from '../components/ToastProvider';
import { Avatar, ErrorState, PageHeader, Skeleton } from '../components/ui';
import { timeAgo } from '../lib/format';
import styles from './NotificationsPage.module.css';

const TYPE_META: Record<
  string,
  { label: string; icon: typeof Bell }
> = {
  upvote: { label: 'Upvote', icon: ThumbsUp },
  comment: { label: 'Comment', icon: MessageCircle },
  answer: { label: 'Answer', icon: MessagesSquare },
  accepted: { label: 'Accepted answer', icon: CheckCircle2 },
  evaluation: { label: 'Answer evaluation', icon: Flag },
  faculty_verified: { label: 'Faculty verification', icon: BadgeCheck },
  verification: { label: 'Student verification', icon: UserCheck },
  faculty: { label: 'Faculty status', icon: BadgeCheck },
  report_review: { label: 'Report review', icon: ShieldCheck },
  moderation: { label: 'Moderation', icon: ShieldCheck },
};

/**
 * Notifications are event records, not an inbox of vague nudges. Each row names
 * the actor, the event, and—when applicable—the post it belongs to.
 */
export function NotificationsPage() {
  usePageTitle('Notifications');
  const { user, setUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const resource = useApiResource<NotificationPageData>('/notifications');
  const data = resource.data;

  // The header badge is part of session state. When this page receives a fresh
  // unread count, keep the global value honest without another request.
  useEffect(() => {
    if (!data || !user || data.unreadCount === user.unreadNotifications) return;
    setUser({ ...user, unreadNotifications: data.unreadCount });
  }, [data, user, setUser]);

  async function markRead(notification: Notification) {
    if (notification.isRead) return;
    try {
      await api.post(`/notifications/${notification.id}/read`);
      if (data) {
        const unreadCount = Math.max(0, data.unreadCount - 1);
        resource.setData({
          notifications: data.notifications.map((item) =>
            item.id === notification.id ? { ...item, isRead: true } : item,
          ),
          unreadCount,
        });
        if (user) setUser({ ...user, unreadNotifications: unreadCount });
      }
    } catch (error) {
      notify('Notification not marked', {
        tone: 'error',
        message: error instanceof ApiError ? error.message : 'Please try again.',
      });
    }
  }

  async function open(notification: Notification) {
    await markRead(notification);
    if (notification.postId) navigate(`/posts/${notification.postId}`);
  }

  async function markAll() {
    try {
      await api.post('/notifications/read-all');
      if (data) {
        resource.setData({
          notifications: data.notifications.map((item) => ({ ...item, isRead: true })),
          unreadCount: 0,
        });
      }
      if (user) setUser({ ...user, unreadNotifications: 0 });
      notify('All caught up', { tone: 'success' });
    } catch (error) {
      notify('Could not mark all as read', {
        tone: 'error',
        message: error instanceof ApiError ? error.message : 'Please try again.',
      });
    }
  }

  const unread = data?.unreadCount ?? 0;

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Your activity"
        title="Notifications"
        lede="Answers, comments, evaluation notes, moderation decisions, and verification updates addressed to you."
        actions={
          unread > 0 ? (
            <button type="button" className={styles.markAll} onClick={() => void markAll()}>
              <CheckCheck size={14} aria-hidden="true" />
              Mark all as read
            </button>
          ) : null
        }
      />

      <div className={styles.summary}>
        <span className={styles.summaryDot} aria-hidden="true" />
        <p>
          {unread > 0
            ? `${unread} unread ${unread === 1 ? 'notification' : 'notifications'}`
            : 'You are caught up.'}
        </p>
        <span className={styles.summaryNote}>
          Qonnect only sends activity about your own posts, answers, reports, and
          account.
        </span>
      </div>

      {resource.loading ? (
        <div className={styles.list}>
          <Skeleton height={86} />
          <Skeleton height={86} />
          <Skeleton height={86} />
        </div>
      ) : null}

      {!resource.loading && resource.error ? (
        <ErrorState message={resource.error.message} onRetry={resource.reload} />
      ) : null}

      {!resource.loading && !resource.error && data?.notifications.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <Bell size={21} />
          </span>
          <h2 className={styles.emptyTitle}>Nothing to catch up on.</h2>
          <p>
            When someone answers your question, comments on your post, or reviews
            your report, it will appear here.
          </p>
          <div className={styles.emptyActions}>
            <Link to="/feed" className={styles.emptyPrimary}>
              Open the feed
            </Link>
            <Link to="/new" className={styles.emptySecondary}>
              Write a post
            </Link>
          </div>
        </div>
      ) : null}

      {data && data.notifications.length > 0 ? (
        <ul className={styles.list} aria-label="Notifications">
          {data.notifications.map((item) => {
            const meta = TYPE_META[item.type] ?? { label: 'Activity', icon: Bell };
            const Icon = meta.icon;
            const content = (
              <>
                <span className={`${styles.typeIcon} ${item.isRead ? styles.typeRead : ''}`}>
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className={styles.copy}>
                  <span className={styles.rowTop}>
                    <span className={styles.typeLabel}>{meta.label}</span>
                    <time dateTime={item.createdAt} className={styles.time}>
                      {timeAgo(item.createdAt)}
                    </time>
                  </span>
                  <span className={styles.message}>{item.message}</span>
                  {item.postTitle ? (
                    <span className={styles.postRef}>“{item.postTitle}”</span>
                  ) : null}
                </span>
                {item.actor ? (
                  <Avatar name={item.actor.displayName} size="sm" />
                ) : (
                  <span className={styles.systemMark} aria-hidden="true">
                    Q
                  </span>
                )}
                {!item.isRead ? (
                  <>
                    <span className={styles.unreadDot} aria-hidden="true" />
                    <span className="srOnly">Unread</span>
                  </>
                ) : null}
              </>
            );

            return (
              <li key={item.id} className={item.isRead ? styles.row : `${styles.row} ${styles.rowUnread}`}>
                {item.postId ? (
                  <button
                    type="button"
                    className={styles.rowButton}
                    onClick={() => void open(item)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={styles.rowStatic}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
