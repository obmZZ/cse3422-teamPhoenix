import { Link, useParams, useSearchParams } from 'react-router';
import {
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  MessageCircle,
  MessagesSquare,
  Settings,
  ThumbsUp,
} from 'lucide-react';
import {
  POST_TYPE_META,
  type FeedResponse,
  type ProfileAnswer,
  type ProfileResponse,
} from '@qonnect/shared';
import { useApiResource } from '../lib/useApiResource';
import { readPageParam, useClampPage } from '../lib/pageParams';
import { usePageTitle } from '../lib/hooks';
import { useAuth } from '../auth/AuthContext';
import { queryString } from '../api/client';
import { Avatar, Badge, ErrorState, RoleBadge, SectionLabel, Skeleton } from '../components/ui';
import { PostCard } from '../components/PostCard';
import { Pagination } from '../components/Pagination';
import { fullDate } from '../lib/format';
import styles from './ProfilePage.module.css';

const PAGE_SIZE = 5;

/**
 * A public profile is a contribution record, not a social scoreboard. It shows
 * the member's role and academic context beside real posts and answers; private
 * fields such as email and student ID are never part of this response.
 */
export function ProfilePage() {
  const { handle = '' } = useParams<{ handle: string }>();
  const { user: me } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'answers' ? 'answers' : 'posts';
  const page = readPageParam(params.get('page'));
  const profile = useApiResource<ProfileResponse>(handle ? `/users/${handle}` : null);
  const answers = useApiResource<{ answers: ProfileAnswer[] }>(
    handle && tab === 'answers' ? `/users/${handle}/answers` : null,
  );
  const posts = useApiResource<FeedResponse>(
    handle && tab === 'posts'
      ? `/posts${queryString({ author: handle, page, limit: PAGE_SIZE })}`
      : null,
  );
  useClampPage(page, posts.data?.pagination.totalPages);
  usePageTitle(profile.data?.user.displayName ?? 'Member');

  function switchTab(next: 'posts' | 'answers') {
    const nextParams = new URLSearchParams();
    if (next === 'answers') nextParams.set('tab', 'answers');
    setParams(nextParams, { replace: true });
  }

  function onPage(nextPage: number) {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (profile.loading) {
    return (
      <div className={styles.loading}>
        <Skeleton height={180} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (profile.error) {
    return (
      <ErrorState message={profile.error.message} onRetry={profile.reload} />
    );
  }

  const view = profile.data;
  if (!view) return null;
  const isOwn = me?.id === view.user.id;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.identity}>
          <Avatar name={view.user.displayName} size="xl" />
          <div className={styles.identityCopy}>
            <p className={styles.eyebrow}>Qonnect member</p>
            <h1 className={styles.name}>{view.user.displayName}</h1>
            <p className={styles.handle}>@{view.user.handle}</p>
            <div className={styles.badges}>
              <RoleBadge role={view.user.role} facultyStatus={view.user.facultyStatus} />
              {view.user.department ? (
                <Badge tone="neutral" className={styles.departmentBadge}>
                  {view.user.department.code} · {view.user.department.name}
                </Badge>
              ) : null}
              {view.user.academicSession ? (
                <Badge tone="neutral">{view.user.academicSession.name}</Badge>
              ) : null}
            </div>
          </div>
        </div>

        <div className={styles.heroActions}>
          {isOwn ? (
            <Link to="/settings" className={styles.secondaryAction}>
              <Settings size={14} aria-hidden="true" />
              Edit profile
            </Link>
          ) : null}
        </div>
      </header>

      <div className={styles.layout}>
        <div className={styles.main}>
          <div className={styles.tabs} role="group" aria-label="Profile contributions">
            <button
              type="button"
              aria-pressed={tab === 'posts'}
              className={tab === 'posts' ? styles.tabActive : styles.tab}
              onClick={() => switchTab('posts')}
            >
              Posts <span>{view.stats.posts}</span>
            </button>
            <button
              type="button"
              aria-pressed={tab === 'answers'}
              className={tab === 'answers' ? styles.tabActive : styles.tab}
              onClick={() => switchTab('answers')}
            >
              Answers <span>{view.stats.answers}</span>
            </button>
          </div>

          {tab === 'posts' ? (
            <div className={styles.tabPanel} role="region" aria-label="Posts">
              {posts.loading ? (
                <>
                  <Skeleton height={190} />
                  <Skeleton height={170} />
                </>
              ) : null}
              {!posts.loading && posts.error ? (
                <ErrorState message={posts.error.message} onRetry={posts.reload} />
              ) : null}
              {!posts.loading && !posts.error && posts.data?.posts.length === 0 ? (
                <div className={styles.empty}>
                  <p className={styles.emptyTitle}>No published posts yet.</p>
                  <p>
                    {isOwn
                      ? 'Your first question or explanation will appear here.'
                      : `${view.user.displayName.split(' ')[0]} has not published a post yet.`}
                  </p>
                  {isOwn ? (
                    <Link to="/new" className={styles.emptyLink}>
                      Write the first one
                    </Link>
                  ) : null}
                </div>
              ) : null}
              <div className={styles.feed}>
                {!posts.loading && !posts.error
                  ? posts.data?.posts.map((post) => <PostCard key={post.id} post={post} />)
                  : null}
              </div>
              {posts.data ? (
                <Pagination
                  page={posts.data.pagination.page}
                  totalPages={posts.data.pagination.totalPages}
                  total={posts.data.pagination.total}
                  onPage={onPage}
                />
              ) : null}
            </div>
          ) : (
            <div className={styles.tabPanel} role="region" aria-label="Answers">
              {answers.loading ? <Skeleton height={210} /> : null}
              {!answers.loading && answers.error ? (
                <ErrorState message={answers.error.message} onRetry={answers.reload} />
              ) : null}
              {!answers.loading &&
              !answers.error &&
              (answers.data?.answers.length ?? 0) === 0 ? (
                <div className={styles.empty}>
                  <p className={styles.emptyTitle}>No published answers yet.</p>
                  <p>
                    Structured answers to questions will be collected here, with
                    their accepted and faculty-verified marks intact.
                  </p>
                </div>
              ) : null}
              <div className={styles.answerList}>
                {answers.data?.answers.map((answer) => (
                  <article key={answer.id} className={styles.answer}>
                    <div className={styles.answerMeta}>
                      <span className={styles.answerSubject}>
                        {answer.subject.code} · {answer.subject.name}
                      </span>
                      <span className={styles.answerType}>
                        {POST_TYPE_META[answer.postType].label}
                      </span>
                    </div>
                    <Link to={`/posts/${answer.postId}#answers`} className={styles.answerTitle}>
                      {answer.postTitle}
                    </Link>
                    <p className={styles.answerExcerpt}>{answer.excerpt}</p>
                    <div className={styles.answerFooter}>
                      <span>{fullDate(answer.createdAt)}</span>
                      {answer.isAccepted ? (
                        <Badge tone="success">
                          <CheckCircle2 size={11} aria-hidden="true" />
                          Accepted
                        </Badge>
                      ) : null}
                      {answer.isFacultyVerified ? (
                        <Badge tone="gold">
                          <BadgeCheck size={11} aria-hidden="true" />
                          Faculty verified
                        </Badge>
                      ) : null}
                      {answer.correctCount > 0 ? (
                        <span>
                          <ThumbsUp size={11} aria-hidden="true" />
                          {answer.correctCount} marked correct
                        </span>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className={styles.aside} aria-label="Profile details">
          <section className={styles.card}>
            <SectionLabel>About</SectionLabel>
            <p className={styles.bio}>
              {view.user.bio?.trim()
                ? view.user.bio
                : isOwn
                  ? 'Add a short academic bio from your settings so classmates know what you study.'
                  : `No bio yet. ${view.user.displayName.split(' ')[0]} is here to read, ask, and answer.`}
            </p>
            <dl className={styles.details}>
              <div>
                <dt>Joined</dt>
                <dd>{fullDate(view.user.joinedAt)}</dd>
              </div>
              {view.user.department ? (
                <div>
                  <dt>Department</dt>
                  <dd>
                    {view.user.department.code} — {view.user.department.name}
                  </dd>
                </div>
              ) : null}
              {view.user.academicSession ? (
                <div>
                  <dt>Session</dt>
                  <dd>{view.user.academicSession.name}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className={`${styles.card} ${styles.statsCard}`}>
            <SectionLabel>Contribution record</SectionLabel>
            <dl className={styles.stats}>
              <div>
                <dt>
                  <BookOpen size={12} aria-hidden="true" /> Posts
                </dt>
                <dd>{view.stats.posts}</dd>
              </div>
              <div>
                <dt>
                  <MessagesSquare size={12} aria-hidden="true" /> Answers
                </dt>
                <dd>{view.stats.answers}</dd>
              </div>
              <div>
                <dt>
                  <MessageCircle size={12} aria-hidden="true" /> Comments
                </dt>
                <dd>{view.stats.comments}</dd>
              </div>
              <div>
                <dt>
                  <CheckCircle2 size={12} aria-hidden="true" /> Accepted
                </dt>
                <dd>{view.stats.acceptedAnswers}</dd>
              </div>
              <div>
                <dt>
                  <BadgeCheck size={12} aria-hidden="true" /> Faculty verified
                </dt>
                <dd>{view.stats.facultyVerifiedAnswers}</dd>
              </div>
              <div>
                <dt>
                  <ThumbsUp size={12} aria-hidden="true" /> Upvotes received
                </dt>
                <dd>{view.stats.upvotesReceived}</dd>
              </div>
            </dl>
            <p className={styles.statsNote}>
              Upvotes measure engagement, not academic correctness. Accepted and
              faculty-verified answers are separate signals.
            </p>
          </section>

          <section className={`${styles.card} ${styles.privacyCard}`}>
            <p className={styles.privacyTitle}>Private by design</p>
            <p>
              Qonnect never publishes email addresses or student IDs. Only a
              member's display name, handle, role, department, session, and
              contributions are shown.
            </p>
            {isOwn ? (
              <Link to="/settings" className={styles.privacyLink}>
                Review your account settings
              </Link>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
