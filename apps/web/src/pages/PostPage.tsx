import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  BadgeCheck,
  CheckCircle2,
  Flag,
  MessageCircle,
  MessagesSquare,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  Answer,
  Comment,
  PostDetail,
  ReportTargetType,
} from '@qonnect/shared';
import { UPVOTE_DISCLAIMER } from '@qonnect/shared';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { usePageTitle } from '../lib/hooks';
import { fullDate, timeAgo } from '../lib/format';
import { AuthorLine, Badge, ErrorState, PageHeader, SectionLabel, Skeleton } from '../components/ui';
import { PostTypeTag } from '../components/PostTypeTag';
import { PostTrustMarkers } from '../components/PostTrustMarkers';
import { ImageGallery } from '../components/ImageGallery';
import { Markdown } from '../components/Markdown';
import { UpvoteButton } from '../components/UpvoteButton';
import { ReportDialog } from '../components/ReportDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { useToast } from '../components/ToastProvider';
import { useApiResource } from '../lib/useApiResource';
import styles from './PostPage.module.css';

interface ReportTarget {
  type: ReportTargetType;
  id: string;
}

/**
 * Post detail is the reading surface: one post, its full images, structured
 * answers for questions, and a flat discussion. Mutations update the local
 * post object from authoritative server responses so counts and trust flags
 * never drift.
 */
export function PostPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const resource = useApiResource<{ post: PostDetail }>(id ? `/posts/${id}` : null);
  const [post, setPost] = useState<PostDetail | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  usePageTitle(post?.title ?? 'Post');

  useEffect(() => {
    if (resource.data?.post) setPost(resource.data.post);
  }, [resource.data]);

  function replaceAnswer(next: Answer) {
    setPost((current) => {
      if (!current) return current;
      const answers = current.answers.map((answer) => (answer.id === next.id ? next : answer));
      const accepted = answers.find((answer) => answer.isAccepted) ?? null;
      return {
        ...current,
        answers,
        acceptedAnswer: accepted,
        acceptedAnswerId: accepted?.id ?? null,
        isAccepted: Boolean(accepted),
        hasFacultyVerifiedAnswer: answers.some((answer) => answer.isFacultyVerified),
      };
    });
  }

  async function acceptAnswer(answerId: string) {
    const result = await api.post<{ acceptedAnswerId: string | null }>(
      `/answers/${answerId}/accept`,
    );
    notify(result.acceptedAnswerId ? 'Answer accepted' : 'Acceptance removed', {
      tone: 'success',
    });
    setPost((current) => {
      if (!current) return current;
      const answers = current.answers.map((answer) => ({
        ...answer,
        isAccepted: answer.id === result.acceptedAnswerId,
        canAccept: Boolean(
          user &&
            current.author.id === user.id &&
            answer.author.id !== user.id &&
            answer.status === 'published' &&
            answer.id !== result.acceptedAnswerId,
        ),
      }));
      const accepted = answers.find((answer) => answer.isAccepted) ?? null;
      return {
        ...current,
        answers,
        acceptedAnswer: accepted,
        acceptedAnswerId: result.acceptedAnswerId,
        isAccepted: Boolean(accepted),
      };
    });
  }

  async function deleteAnswer(answerId: string) {
    await api.delete(`/answers/${answerId}`);
    setPost((current) => {
      if (!current) return current;
      const answers = current.answers.filter((answer) => answer.id !== answerId);
      const accepted = answers.find((answer) => answer.isAccepted) ?? null;
      return {
        ...current,
        answers,
        acceptedAnswer: accepted,
        acceptedAnswerId: accepted?.id ?? null,
        isAccepted: Boolean(accepted),
        answerCount: answers.length,
        hasFacultyVerifiedAnswer: answers.some((answer) => answer.isFacultyVerified),
      };
    });
    notify('Answer removed', { tone: 'success' });
  }

  async function deleteComment(commentId: string) {
    await api.delete(`/comments/${commentId}`);
    setPost((current) =>
      current
        ? {
            ...current,
            comments: current.comments.filter((comment) => comment.id !== commentId),
            commentCount: Math.max(0, current.commentCount - 1),
          }
        : current,
    );
    notify('Comment removed', { tone: 'success' });
  }

  async function deletePost() {
    if (!post) return;
    await api.delete(`/posts/${post.id}`);
    notify('Post removed', {
      tone: 'success',
      message: 'The post is no longer visible in the community.',
    });
    navigate('/feed');
  }

  if (resource.loading) {
    return (
      <div className={styles.loading}>
        <Skeleton height={52} />
        <Skeleton height={360} />
        <Skeleton height={180} />
      </div>
    );
  }

  if (resource.error) {
    return (
      <>
        <PageHeader
          eyebrow="Post"
          title="This page is unavailable"
          lede="The post may have been removed, hidden, or never existed."
        />
        <ErrorState message={resource.error.message} onRetry={resource.reload} />
        <p className={styles.backToFeed}>
          <Link to="/feed">Return to the feed</Link>
        </p>
      </>
    );
  }

  if (!post) return null;

  const canReport =
    Boolean(user?.permissions.canParticipate) &&
    user?.id !== post.author.id &&
    post.status === 'published';
  const participationBlocked = user !== null && !user.permissions.canParticipate;
  const loginNext = `${location.pathname}${location.search}#answers`;

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link to="/feed">Feed</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/subjects/${post.subject.slug}`}>{post.subject.code}</Link>
        <span aria-hidden="true">/</span>
        <span>{post.type === 'question' ? 'Question' : 'Post'}</span>
      </nav>

      {post.status !== 'published' ? (
        <div className={styles.statusNotice} role="status">
          <ShieldCheck size={17} aria-hidden="true" />
          <p>
            This post is <strong>{post.status}</strong> and is not visible publicly.
            {post.canModerate ? (
              <>
                {' '}
                <Link to="/admin">Review it in the moderation queue.</Link>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      <div className={styles.layout}>
        <div className={styles.main}>
          <article className={styles.article}>
            <div className={styles.typeRow}>
              <PostTypeTag type={post.type} large />
              <Link to={`/subjects/${post.subject.slug}`} className={styles.subjectChip}>
                {post.subject.code} · {post.subject.name}
              </Link>
              {post.academicSession ? (
                <span className={styles.session}>{post.academicSession.name}</span>
              ) : null}
            </div>

            <h1 className={styles.title}>{post.title}</h1>

            <div className={styles.byline}>
              <AuthorLine
                author={post.author}
                size="md"
                meta={
                  <>
                    <time dateTime={post.createdAt}>{fullDate(post.createdAt)}</time>
                    {post.isEdited ? <span> · edited</span> : null}
                  </>
                }
              />
              <div className={styles.bylineActions}>
                {canReport ? (
                  <button
                    type="button"
                    className={styles.textAction}
                    onClick={() => setReport({ type: 'post', id: post.id })}
                  >
                    <Flag size={13} aria-hidden="true" />
                    Report
                  </button>
                ) : null}
                {post.canEdit ? (
                  <Link to={`/posts/${post.id}/edit`} className={styles.textAction}>
                    <Pencil size={13} aria-hidden="true" />
                    Edit
                  </Link>
                ) : null}
                {post.canEdit ? (
                  <button
                    type="button"
                    className={styles.textAction}
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Delete
                  </button>
                ) : null}
                {post.canModerate && post.status === 'published' ? (
                  <Link to={`/admin?tab=content&type=post&id=${post.id}`} className={styles.textAction}>
                    <ShieldCheck size={13} aria-hidden="true" />
                    Moderate
                  </Link>
                ) : null}
              </div>
            </div>

            <Markdown className={styles.body}>{post.body}</Markdown>

            {post.images.length > 0 ? (
              <ImageGallery images={post.images} title={post.title} />
            ) : null}

            {post.tags.length > 0 ? (
              <ul className={styles.tags} aria-label="Tags">
                {post.tags.map((tag) => (
                  <li key={tag}>#{tag}</li>
                ))}
              </ul>
            ) : null}

            <footer className={styles.articleFooter}>
              <div className={styles.engagement}>
                <UpvoteButton
                  postId={post.id}
                  authorId={post.author.id}
                  count={post.upvoteCount}
                  upvoted={post.hasUpvoted}
                  size="md"
                  onChange={(next) =>
                    setPost((current) =>
                      current
                        ? { ...current, upvoteCount: next.count, hasUpvoted: next.upvoted }
                        : current,
                    )
                  }
                />
                <a href="#comments" className={styles.engagementLink}>
                  <MessageCircle size={16} aria-hidden="true" />
                  {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
                </a>
                {post.type === 'question' ? (
                  <a href="#answers" className={styles.engagementLink}>
                    <MessagesSquare size={16} aria-hidden="true" />
                    {post.answerCount} {post.answerCount === 1 ? 'answer' : 'answers'}
                  </a>
                ) : null}
              </div>
              <p className={styles.voteNote}>{UPVOTE_DISCLAIMER}</p>
            </footer>
          </article>

          {post.type === 'question' ? (
            <section id="answers" className={styles.section} aria-labelledby="answers-title">
              <div className={styles.sectionHead}>
                <div>
                  <SectionLabel>Structured answers</SectionLabel>
                  <h2 id="answers-title" className={styles.sectionTitle}>
                    {post.answerCount} {post.answerCount === 1 ? 'answer' : 'answers'}
                  </h2>
                </div>
                <div className={styles.sectionMeta}>
                  <PostTrustMarkers post={post} />
                </div>
              </div>

              {post.answers.length === 0 ? (
                <div className={styles.emptyAnswers}>
                  <p className={styles.emptyTitle}>No one has answered yet.</p>
                  <p>
                    If you know the step this question is missing, write a clear
                    explanation. The asker can mark one answer as accepted.
                  </p>
                </div>
              ) : null}

              <div className={styles.answerList}>
                {post.answers.map((answer) => (
                  <AnswerCard
                    key={answer.id}
                    answer={answer}
                    postAuthorId={post.author.id}
                    onReplace={replaceAnswer}
                    onAccept={() => acceptAnswer(answer.id)}
                    onRemoveAccept={() => acceptAnswer(answer.id)}
                    onDelete={() => deleteAnswer(answer.id)}
                    onReport={() => setReport({ type: 'answer', id: answer.id })}
                  />
                ))}
              </div>

              {user?.permissions.canParticipate ? (
                <AnswerComposer
                  postId={post.id}
                  onCreated={(answer) => {
                    setPost((current) =>
                      current
                        ? {
                            ...current,
                            answers: [...current.answers, answer],
                            answerCount: current.answerCount + 1,
                            hasFacultyVerifiedAnswer:
                              current.hasFacultyVerifiedAnswer || answer.isFacultyVerified,
                          }
                        : current,
                    );
                  }}
                />
              ) : (
                <SignInPrompt
                  title={participationBlocked ? 'Verification needed to answer' : 'Sign in to answer'}
                  body="Structured answers are open to verified UIU students."
                  next={loginNext}
                  disabled={participationBlocked}
                />
              )}
            </section>
          ) : null}

          <section id="comments" className={styles.section} aria-labelledby="comments-title">
            <div className={styles.sectionHead}>
              <div>
                <SectionLabel>Discussion</SectionLabel>
                <h2 id="comments-title" className={styles.sectionTitle}>
                  {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
                </h2>
              </div>
            </div>

            {post.comments.length === 0 ? (
              <p className={styles.noComments}>
                No discussion yet. Add context, a follow-up, or a thank-you.
              </p>
            ) : (
              <ul className={styles.comments}>
                {post.comments.map((comment) => (
                  <CommentItem
                    key={comment.id}
                    comment={comment}
                    onDelete={() => deleteComment(comment.id)}
                    onReport={() => setReport({ type: 'comment', id: comment.id })}
                  />
                ))}
              </ul>
            )}

            {user?.permissions.canParticipate ? (
              <CommentComposer
                postId={post.id}
                onCreated={(comment) => {
                  setPost((current) =>
                    current
                      ? {
                          ...current,
                          comments: [...current.comments, comment],
                          commentCount: current.commentCount + 1,
                        }
                      : current,
                  );
                }}
              />
            ) : (
              <SignInPrompt
                title="Join the discussion"
                body="Comments are open to verified UIU students."
                next={`${location.pathname}${location.search}#comments`}
                disabled={participationBlocked}
              />
            )}
          </section>
        </div>

        <aside className={styles.aside} aria-label="Post context">
          <section className={styles.asideCard}>
            <SectionLabel>Academic context</SectionLabel>
            <h2 className={styles.asideTitle}>{post.subject.name}</h2>
            <p className={styles.asideCode}>{post.subject.code}</p>
            <dl className={styles.facts}>
              <div>
                <dt>Post type</dt>
                <dd>{post.type}</dd>
              </div>
              <div>
                <dt>Session</dt>
                <dd>{post.academicSession?.name ?? 'Not specified'}</dd>
              </div>
              <div>
                <dt>Published</dt>
                <dd>{fullDate(post.createdAt)}</dd>
              </div>
              {post.isEdited ? (
                <div>
                  <dt>Edited</dt>
                  <dd>{fullDate(post.updatedAt)}</dd>
                </div>
              ) : null}
            </dl>
            <Link to={`/subjects/${post.subject.slug}`} className={styles.asideLink}>
              Visit the subject hub
            </Link>
          </section>

          <section className={`${styles.asideCard} ${styles.trustAside}`}>
            <SectionLabel>Trust signals</SectionLabel>
            <ul>
              <li>
                <MessagesSquare size={14} aria-hidden="true" />
                <span>
                  <strong>Upvotes</strong> measure community engagement.
                </span>
              </li>
              <li>
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>
                  <strong>Accepted</strong> is chosen by the person who asked.
                </span>
              </li>
              <li>
                <BadgeCheck size={14} aria-hidden="true" />
                <span>
                  <strong>Faculty verified</strong> is a separate expert review.
                </span>
              </li>
            </ul>
            <p>Each signal answers a different question. None is a grade.</p>
          </section>
        </aside>
      </div>

      {report ? (
        <ReportDialog
          targetType={report.type}
          targetId={report.id}
          onClose={() => setReport(null)}
        />
      ) : null}

      {deleteOpen ? (
        <ConfirmDialog
          title="Delete this post?"
          body="The post will be removed from the community. This cannot be undone from the interface."
          confirmLabel="Delete post"
          pendingLabel="Deleting…"
          onConfirm={deletePost}
          onClose={() => setDeleteOpen(false)}
        />
      ) : null}
    </div>
  );
}

/* ── Answers ─────────────────────────────────────────────────────────────── */

function AnswerCard({
  answer,
  postAuthorId,
  onReplace,
  onAccept,
  onRemoveAccept,
  onDelete,
  onReport,
}: {
  answer: Answer;
  postAuthorId: string;
  onReplace: (answer: Answer) => void;
  onAccept: () => Promise<void>;
  onRemoveAccept: () => Promise<void>;
  onDelete: () => Promise<void>;
  onReport: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const [verdict, setVerdict] = useState<'correct' | 'incorrect' | null>(null);
  const [explanation, setExplanation] = useState(answer.evaluation.currentUserExplanation ?? '');
  const [explanationError, setExplanationError] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(answer.body);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [removingAcceptance, setRemovingAcceptance] = useState(false);

  const isOwn = user?.id === answer.author.id;
  const canRemoveVerification =
    Boolean(user?.permissions.canAdminister) ||
    Boolean(
      user?.permissions.canFacultyVerify &&
        answer.facultyVerifiedBy?.id === user.id,
    );

  async function evaluate(nextVerdict: 'correct' | 'incorrect') {
    if (nextVerdict === 'incorrect') {
      setVerdict('incorrect');
      setExplanationError(null);
      return;
    }
    setVerdict(null);
    await submitEvaluation('correct', undefined);
  }

  async function submitEvaluation(
    nextVerdict: 'correct' | 'incorrect',
    note: string | undefined,
  ) {
    setEvaluating(true);
    setExplanationError(null);
    try {
      const response = await api.put<{ answer: Answer }>(`/answers/${answer.id}/evaluation`, {
        verdict: nextVerdict,
        explanation: note,
      });
      onReplace(response.answer);
      notify(nextVerdict === 'correct' ? 'Marked correct' : 'Correction requested', {
        tone: 'success',
        message:
          nextVerdict === 'correct'
            ? 'Your evaluation is separate from post upvotes.'
            : 'The author will see your explanation.',
      });
      setVerdict(null);
    } catch (caught) {
      const message =
        caught instanceof ApiError ? caught.message : 'The evaluation could not be saved.';
      setExplanationError(message);
      notify('Evaluation not saved', { tone: 'error', message });
    } finally {
      setEvaluating(false);
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditError(null);
    if (editBody.trim().length < 10) {
      setEditError('Keep at least 10 characters in the answer.');
      return;
    }
    setSavingEdit(true);
    try {
      const response = await api.patch<{ answer: Answer }>(`/answers/${answer.id}`, {
        body: editBody,
      });
      onReplace(response.answer);
      setEditing(false);
      notify('Answer updated', { tone: 'success' });
    } catch (caught) {
      setEditError(
        caught instanceof ApiError ? caught.message : 'The answer could not be updated.',
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function accept() {
    setAccepting(true);
    try {
      await onAccept();
    } catch (caught) {
      notify('Acceptance not saved', {
        tone: 'error',
        message: caught instanceof ApiError ? caught.message : 'Please try again.',
      });
    } finally {
      setAccepting(false);
    }
  }

  async function removeAcceptance() {
    setRemovingAcceptance(true);
    try {
      await onRemoveAccept();
    } catch (caught) {
      notify('Acceptance not changed', {
        tone: 'error',
        message: caught instanceof ApiError ? caught.message : 'Please try again.',
      });
    } finally {
      setRemovingAcceptance(false);
    }
  }

  return (
    <article
      className={`${styles.answerCard} ${answer.isAccepted ? styles.accepted : ''}`}
      aria-label={answer.isAccepted ? 'Accepted answer' : `Answer by ${answer.author.displayName}`}
    >
      <div className={styles.answerTop}>
        <AuthorLine
          author={answer.author}
          meta={
            <>
              <time dateTime={answer.createdAt}>{timeAgo(answer.createdAt)}</time>
              {answer.isEdited ? <span> · edited</span> : null}
            </>
          }
        />
        <div className={styles.answerBadges}>
          {answer.isAccepted ? (
            <Badge tone="success">
              <CheckCircle2 size={11} aria-hidden="true" />
              Accepted answer
            </Badge>
          ) : null}
          {answer.isFacultyVerified ? (
            <Badge tone="gold">
              <BadgeCheck size={11} aria-hidden="true" />
              Faculty verified
            </Badge>
          ) : null}
        </div>
      </div>

      {answer.isFacultyVerified ? (
        <div className={styles.facultyNote}>
          <BadgeCheck size={14} aria-hidden="true" />
          <p>
            Verified by {answer.facultyVerifiedBy?.displayName ?? 'a UIU faculty member'}
            {answer.facultyVerifiedBy?.handle ? ` (@${answer.facultyVerifiedBy.handle})` : ''}
            {answer.facultyVerifiedAt ? ` on ${fullDate(answer.facultyVerifiedAt)}` : ''}.
            {answer.facultyVerificationNote ? (
              <span className={styles.facultyNoteText}>
                {' '}
                “{answer.facultyVerificationNote}”
              </span>
            ) : null}
          </p>
        </div>
      ) : null}

      {editing ? (
        <form className={styles.editForm} onSubmit={(event) => void saveEdit(event)}>
          <label htmlFor={`edit-answer-${answer.id}`} className="srOnly">
            Edit answer
          </label>
          <textarea
            id={`edit-answer-${answer.id}`}
            className={styles.textarea}
            value={editBody}
            onChange={(event) => setEditBody(event.target.value)}
            rows={7}
          />
          {editError ? (
            <p className={styles.formError} role="alert">
              {editError}
            </p>
          ) : null}
          <div className={styles.formActions}>
            <button type="button" className={styles.cancelButton} onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="submit" className={styles.publishButton} disabled={savingEdit}>
              {savingEdit ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      ) : (
        <Markdown className={styles.answerBody}>{answer.body}</Markdown>
      )}

      <div className={styles.answerFooter}>
        <div className={styles.evaluation}>
          <span className={styles.evalLabel}>Peer correctness</span>
          <span className={styles.evalCounts}>
            {answer.evaluation.correctCount} marked correct ·{' '}
            {answer.evaluation.incorrectCount} requested correction
          </span>
          {answer.evaluation.canEvaluate ? (
            <div className={styles.evalButtons}>
              <button
                type="button"
                className={`${styles.evalButton} ${
                  answer.evaluation.currentUserVerdict === 'correct' ? styles.evalCorrect : ''
                }`}
                onClick={() => void evaluate('correct')}
                disabled={evaluating}
                aria-pressed={answer.evaluation.currentUserVerdict === 'correct'}
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                Correct
              </button>
              <button
                type="button"
                className={`${styles.evalButton} ${
                  answer.evaluation.currentUserVerdict === 'incorrect' ? styles.evalIncorrect : ''
                }`}
                onClick={() => void evaluate('incorrect')}
                disabled={evaluating}
                aria-pressed={answer.evaluation.currentUserVerdict === 'incorrect'}
              >
                <Flag size={13} aria-hidden="true" />
                Request correction
              </button>
            </div>
          ) : isOwn ? (
            <span className={styles.ownNote}>You cannot evaluate your own answer.</span>
          ) : !user ? (
            <Link
              to={`/login?next=${encodeURIComponent(location.pathname)}`}
              className={styles.ownNote}
            >
              Sign in to evaluate this answer.
            </Link>
          ) : null}

          {verdict === 'incorrect' ? (
            <form
              className={styles.correctionForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (!explanation.trim()) {
                  setExplanationError('Explain what is incorrect so the answer can be improved.');
                  return;
                }
                void submitEvaluation('incorrect', explanation);
              }}
            >
              <label htmlFor={`correction-${answer.id}`} className={styles.correctionLabel}>
                What needs correcting?
              </label>
              <textarea
                id={`correction-${answer.id}`}
                className={styles.textarea}
                value={explanation}
                onChange={(event) => setExplanation(event.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Point to the step, concept, or result that needs another look."
              />
              {explanationError ? (
                <p className={styles.formError} role="alert">
                  {explanationError}
                </p>
              ) : null}
              <div className={styles.formActions}>
                <button
                  type="button"
                  className={styles.cancelButton}
                  onClick={() => {
                    setVerdict(null);
                    setExplanationError(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className={styles.publishButton} disabled={evaluating}>
                  {evaluating ? 'Saving…' : 'Submit correction'}
                </button>
              </div>
            </form>
          ) : null}
          {answer.evaluation.currentUserVerdict === 'incorrect' &&
          verdict !== 'incorrect' &&
          answer.evaluation.currentUserExplanation ? (
            <p className={styles.yourExplanation}>
              Your correction note: “{answer.evaluation.currentUserExplanation}”
            </p>
          ) : null}
        </div>

        <div className={styles.answerActions}>
          {answer.canAccept ? (
            <button
              type="button"
              className={styles.acceptButton}
              onClick={() => void accept()}
              disabled={accepting}
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              {accepting ? 'Accepting…' : 'Accept answer'}
            </button>
          ) : null}
          {answer.isAccepted && user?.id === postAuthorId ? (
            <button
              type="button"
              className={styles.textAction}
              onClick={() => void removeAcceptance()}
              disabled={removingAcceptance}
            >
              {removingAcceptance ? 'Removing…' : 'Remove acceptance'}
            </button>
          ) : null}
          {answer.canFacultyVerify ? (
            <button
              type="button"
              className={styles.textAction}
              onClick={() => setVerifyOpen(true)}
            >
              <BadgeCheck size={13} aria-hidden="true" />
              {answer.isFacultyVerified ? 'Update verification' : 'Faculty verify'}
            </button>
          ) : null}
          {answer.canEdit ? (
            <button
              type="button"
              className={styles.textAction}
              onClick={() => {
                setEditing(true);
                setEditBody(answer.body);
              }}
            >
              <Pencil size={13} aria-hidden="true" />
              Edit
            </button>
          ) : null}
          {answer.canEdit ? (
            <button
              type="button"
              className={styles.textAction}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={13} aria-hidden="true" />
              Delete
            </button>
          ) : null}
          {user?.permissions.canParticipate && !isOwn ? (
            <button type="button" className={styles.iconAction} onClick={onReport} aria-label="Report answer">
              <Flag size={13} />
            </button>
          ) : null}
          {canRemoveVerification && answer.isFacultyVerified ? (
            <RemoveVerificationButton answer={answer} onReplace={onReplace} />
          ) : null}
        </div>
      </div>

      {verifyOpen ? (
        <FacultyVerifyModal
          answer={answer}
          onClose={() => setVerifyOpen(false)}
          onSaved={(next) => {
            onReplace(next);
            setVerifyOpen(false);
          }}
        />
      ) : null}

      {deleteOpen ? (
        <ConfirmDialog
          title="Delete this answer?"
          body="The answer will be removed from the question. If it was accepted, the acceptance will be cleared."
          confirmLabel="Delete answer"
          pendingLabel="Deleting…"
          onConfirm={onDelete}
          onClose={() => setDeleteOpen(false)}
        />
      ) : null}
    </article>
  );
}

function RemoveVerificationButton({
  answer,
  onReplace,
}: {
  answer: Answer;
  onReplace: (answer: Answer) => void;
}) {
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.textAction} onClick={() => setOpen(true)}>
        Remove verification
      </button>
      {open ? (
        <ConfirmDialog
          title="Remove faculty verification?"
          body="The public Faculty verified marker and its note will be removed from this answer."
          confirmLabel="Remove verification"
          pendingLabel="Removing…"
          onConfirm={async () => {
            const response = await api.delete<{ answer: Answer | null }>(
              `/answers/${answer.id}/faculty-verify`,
            );
            if (response.answer) onReplace(response.answer);
            notify('Verification removed', { tone: 'success' });
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function FacultyVerifyModal({
  answer,
  onClose,
  onSaved,
}: {
  answer: Answer;
  onClose: () => void;
  onSaved: (answer: Answer) => void;
}) {
  const { notify } = useToast();
  const [note, setNote] = useState(answer.facultyVerificationNote ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await api.post<{ answer: Answer | null }>(
        `/answers/${answer.id}/faculty-verify`,
        note.trim() ? { note: note.trim() } : {},
      );
      if (response.answer) onSaved(response.answer);
      notify('Answer verified', {
        tone: 'success',
        message: 'The Faculty verified signal is now visible to everyone.',
      });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'The verification could not be saved.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title="Faculty verification"
      description="This is an expert-review signal, separate from acceptance and peer correctness. Your name, the time, and an optional note are recorded publicly."
      onClose={onClose}
      width="sm"
    >
      <form className={styles.verifyForm} onSubmit={(event) => void submit(event)}>
        <label htmlFor={`faculty-note-${answer.id}`} className={styles.correctionLabel}>
          Verification note (optional)
        </label>
        <textarea
          id={`faculty-note-${answer.id}`}
          className={styles.textarea}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={4}
          maxLength={500}
          placeholder="e.g. “The derivation is sound; note the convention used in step 3.”"
        />
        {error ? (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.formActions}>
          <button type="button" className={styles.cancelButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.publishButton} disabled={pending}>
            {pending ? 'Saving…' : 'Verify answer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ── Comments ────────────────────────────────────────────────────────────── */

function CommentItem({
  comment,
  onDelete,
  onReport,
}: {
  comment: Comment;
  onDelete: () => Promise<void>;
  onReport: () => void;
}) {
  const { user } = useAuth();
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <li className={styles.comment}>
      <AuthorLine
        author={comment.author}
        size="xs"
        meta={<time dateTime={comment.createdAt}>{timeAgo(comment.createdAt)}</time>}
      />
      <div className={styles.commentBody}>
        <Markdown>{comment.body}</Markdown>
      </div>
      <div className={styles.commentActions}>
        {comment.canDelete ? (
          <button type="button" className={styles.iconText} onClick={() => setDeleteOpen(true)}>
            <Trash2 size={12} aria-hidden="true" />
            Delete
          </button>
        ) : null}
        {user?.permissions.canParticipate && user.id !== comment.author.id ? (
          <button type="button" className={styles.iconText} onClick={onReport}>
            <Flag size={12} aria-hidden="true" />
            Report
          </button>
        ) : null}
      </div>
      {deleteOpen ? (
        <ConfirmDialog
          title="Delete this comment?"
          body="The comment will be removed from the discussion."
          confirmLabel="Delete comment"
          pendingLabel="Deleting…"
          onConfirm={onDelete}
          onClose={() => setDeleteOpen(false)}
        />
      ) : null}
    </li>
  );
}

/* ── Composers ───────────────────────────────────────────────────────────── */

function AnswerComposer({
  postId,
  onCreated,
}: {
  postId: string;
  onCreated: (answer: Answer) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (body.trim().length < 10) {
      setError('Write at least 10 characters so the explanation is useful.');
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ answer: Answer }>(`/posts/${postId}/answers`, {
        body,
      });
      onCreated(response.answer);
      setBody('');
      notify('Answer posted', {
        tone: 'success',
        message: 'The asker can now review it and accept one answer.',
      });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'The answer could not be posted.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.composer} onSubmit={(event) => void submit(event)}>
      <div className={styles.composerHead}>
        <h3>Your answer</h3>
        <span>Explain the reasoning, not just the result.</span>
      </div>
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      <label htmlFor="answer-body" className="srOnly">
        Write an answer
      </label>
      <textarea
        id="answer-body"
        className={styles.textarea}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        rows={7}
        maxLength={12000}
        placeholder={`Write as ${user?.displayName ?? 'a student'}… Markdown is supported for lists, code, and equations.`}
      />
      <div className={styles.composerFooter}>
        <span className={styles.charCount}>{body.length} / 12,000</span>
        <button type="submit" className={styles.publishButton} disabled={pending}>
          {pending ? 'Posting…' : 'Post answer'}
        </button>
      </div>
    </form>
  );
}

function CommentComposer({
  postId,
  onCreated,
}: {
  postId: string;
  onCreated: (comment: Comment) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!body.trim()) {
      setError('Write a comment first.');
      return;
    }
    setPending(true);
    try {
      const response = await api.post<{ comment: Comment }>(`/posts/${postId}/comments`, {
        body,
      });
      onCreated(response.comment);
      setBody('');
      notify('Comment added', { tone: 'success' });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'The comment could not be added.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.commentComposer} onSubmit={(event) => void submit(event)}>
      <label htmlFor="comment-body" className="srOnly">
        Add a comment
      </label>
      <textarea
        id="comment-body"
        className={styles.commentInput}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        rows={3}
        maxLength={2000}
        placeholder={`Add to the discussion as ${user?.displayName ?? 'a member'}…`}
      />
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.commentFooter}>
        <span className={styles.charCount}>{body.length} / 2,000</span>
        <button type="submit" className={styles.publishButton} disabled={pending}>
          {pending ? 'Adding…' : 'Add comment'}
        </button>
      </div>
    </form>
  );
}

function SignInPrompt({
  title,
  body,
  next,
  disabled = false,
}: {
  title: string;
  body: string;
  next: string;
  disabled?: boolean;
}) {
  return (
    <div className={styles.signInPrompt}>
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
      {disabled ? (
        <Link to="/onboarding" className={styles.promptLink}>
          View verification status
        </Link>
      ) : (
        <Link
          to={`/login?next=${encodeURIComponent(next)}`}
          className={styles.promptLink}
        >
          Sign in
        </Link>
      )}
    </div>
  );
}
