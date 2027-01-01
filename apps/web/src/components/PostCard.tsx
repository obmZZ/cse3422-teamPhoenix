import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { MessageCircle, MessagesSquare } from 'lucide-react';
import type { PostSummary } from '@qonnect/shared';
import { timeAgo } from '../lib/format';
import { AuthorLine } from './ui';
import { PostTypeTag } from './PostTypeTag';
import { PostTrustMarkers } from './PostTrustMarkers';
import { ImageGallery } from './ImageGallery';
import { UpvoteButton } from './UpvoteButton';
import styles from './PostCard.module.css';

/**
 * The primary feed unit. It is deliberately an article rather than a wholly
 * clickable card: the title, subject, comments, and upvote each keep their own
 * focus target, avoiding accidental navigation while voting.
 */
export function PostCard({ post }: { post: PostSummary }) {
  const [vote, setVote] = useState({ upvoted: post.hasUpvoted, count: post.upvoteCount });

  // Feed refetches can replace this card with fresher server counts while it
  // remains mounted. Keep the local toggle in sync instead of showing stale
  // numbers after a filter change or moderation refresh.
  useEffect(() => {
    setVote({ upvoted: post.hasUpvoted, count: post.upvoteCount });
  }, [post.id, post.hasUpvoted, post.upvoteCount]);

  return (
    <article className={styles.card}>
      <div className={styles.top}>
        <AuthorLine
          author={post.author}
          meta={
            <>
              <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
              <span aria-hidden="true"> · </span>
              <Link to={`/subjects/${post.subject.slug}`} className={styles.subjectLink}>
                {post.subject.code}
              </Link>
              {post.academicSession ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{post.academicSession.name}</span>
                </>
              ) : null}
            </>
          }
        />
        <PostTypeTag type={post.type} />
      </div>

      <Link to={`/posts/${post.id}`} className={styles.titleLink}>
        <h2 className={styles.title}>{post.title}</h2>
      </Link>

      <p className={styles.excerpt}>{post.excerpt}</p>

      <p className={styles.courseLine}>
        <Link to={`/subjects/${post.subject.slug}`} className={styles.course}>
          {post.subject.name}
        </Link>
        {post.tags.length > 0 ? (
          <span className={styles.tags} role="list" aria-label="Tags">
            {post.tags.slice(0, 3).map((tag) => (
              <span key={tag} role="listitem" className={styles.tag}>
                #{tag}
              </span>
            ))}
          </span>
        ) : null}
      </p>

      {post.images.length > 0 ? (
        <ImageGallery images={post.images} title={post.title} compact />
      ) : null}

      <footer className={styles.footer}>
        <div className={styles.actions}>
          <UpvoteButton
            postId={post.id}
            authorId={post.author.id}
            count={vote.count}
            upvoted={vote.upvoted}
            onChange={setVote}
          />
          <Link
            to={`/posts/${post.id}#comments`}
            className={styles.action}
            aria-label={`${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'}`}
          >
            <MessageCircle size={15} strokeWidth={1.9} aria-hidden="true" />
            <span>{post.commentCount}</span>
          </Link>
          {post.type === 'question' ? (
            <Link
              to={`/posts/${post.id}#answers`}
              className={styles.action}
              aria-label={`${post.answerCount} ${post.answerCount === 1 ? 'answer' : 'answers'}`}
            >
              <MessagesSquare size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>{post.answerCount}</span>
            </Link>
          ) : null}
          <span className={styles.separator} aria-hidden="true" />
          <Link to={`/subjects/${post.subject.slug}`} className={styles.subjectFooter}>
            {post.subject.code}
          </Link>
          {post.isEdited ? <span className={styles.edited}>edited</span> : null}
        </div>
        <PostTrustMarkers post={post} />
      </footer>
    </article>
  );
}
