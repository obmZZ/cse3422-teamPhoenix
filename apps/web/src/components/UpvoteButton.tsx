import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowUp } from 'lucide-react';
import { ACCOUNT_STATUS_META } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useToast } from './ToastProvider';
import styles from './UpvoteButton.module.css';

interface UpvoteButtonProps {
  postId: string;
  authorId: string;
  count: number;
  upvoted: boolean;
  size?: 'sm' | 'md';
  onChange: (next: { upvoted: boolean; count: number }) => void;
}

/**
 * The only general post-voting control. It is a real toggle backed by a unique
 * database key; the server returns the authoritative count after each press.
 */
export function UpvoteButton({
  postId,
  authorId,
  count,
  upvoted,
  size = 'sm',
  onChange,
}: UpvoteButtonProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [pending, setPending] = useState(false);

  async function handleClick() {
    if (!user) {
      notify('Sign in to upvote', { message: 'Upvotes are reserved for verified UIU members.' });
      navigate(`/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
      return;
    }
    if (!user.permissions.canParticipate) {
      notify('Account still in review', {
        tone: 'error',
        message: ACCOUNT_STATUS_META[user.accountStatus].description,
      });
      return;
    }
    if (user.id === authorId) {
      notify('That is your post', {
        message: 'Community upvotes are for posts written by other members.',
      });
      return;
    }

    setPending(true);
    try {
      const result = await api.post<{ upvoted: boolean; count: number }>(`/posts/${postId}/upvote`);
      onChange(result);
    } catch (error) {
      notify('Upvote did not register', {
        tone: 'error',
        message:
          error instanceof ApiError ? error.message : 'Check your connection and try again.',
      });
    } finally {
      setPending(false);
    }
  }

  const label = `${count} ${upvoted ? 'Upvoted' : 'Upvote'} — ${
    upvoted ? 'remove your upvote' : 'upvote this post'
  }.`;

  return (
    <button
      type="button"
      className={`${styles.button} ${size === 'md' ? styles.medium : ''} ${
        upvoted ? styles.selected : ''
      }`}
      aria-pressed={upvoted}
      aria-label={label}
      title="Community engagement — not academic correctness"
      onClick={handleClick}
      disabled={pending}
    >
      <ArrowUp size={size === 'md' ? 17 : 15} strokeWidth={2.1} aria-hidden="true" />
      <span className={styles.count}>{count}</span>
      {' '}
      {size === 'md' ? <span className={styles.word}>{upvoted ? 'Upvoted' : 'Upvote'}</span> : null}
      {pending ? <span className={styles.pulse} aria-hidden="true" /> : null}
    </button>
  );
}
