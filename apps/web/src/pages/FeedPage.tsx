import { useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowUp,
  BadgeCheck,
  BookOpenCheck,
  CheckCircle2,
  LayoutList,
  PenLine,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  FEED_SORTS,
  PAGE_SIZE,
  POST_TYPES,
  POST_TYPE_META,
  type FeedResponse,
  type FeedSort,
  type PostType,
} from '@qonnect/shared';
import { useAuth } from '../auth/AuthContext';
import { useApiResource } from '../lib/useApiResource';
import { readPageParam, useClampPage } from '../lib/pageParams';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { queryString } from '../api/client';
import { PostCard } from '../components/PostCard';
import { POST_TYPE_ICON } from '../components/PostTypeTag';
import { ScrollableTabs } from '../components/ScrollableTabs';
import {
  Avatar,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionLabel,
  Skeleton,
} from '../components/ui';
import { Pagination } from '../components/Pagination';
import styles from './FeedPage.module.css';

const TYPE_TABS: Array<{ value: PostType | 'all'; label: string }> = [
  { value: 'all', label: 'All posts' },
  ...POST_TYPES.map((type) => ({ value: type, label: POST_TYPE_META[type].plural })),
];

const PROMPT_ACTIONS: Array<{ type: PostType; label: string }> = [
  { type: 'question', label: 'Ask a question' },
  { type: 'discussion', label: 'Start a discussion' },
  { type: 'knowledge', label: 'Share knowledge' },
  { type: 'image', label: 'Share an image' },
];

function parseType(value: string | null): PostType | 'all' {
  return POST_TYPES.includes(value as PostType) ? (value as PostType) : 'all';
}

function parseSort(value: string | null): FeedSort {
  return FEED_SORTS.includes(value as FeedSort) ? (value as FeedSort) : 'latest';
}

/**
 * Home feed. Filter state lives in the URL so search results, subjects, and
 * paginated pages can be shared and restored with browser history.
 */
export function FeedPage() {
  usePageTitle('Home feed');
  const [params, setParams] = useSearchParams();
  const structure = useAcademicStructure();
  const { user } = useAuth();

  const sort = parseSort(params.get('sort'));
  const type = parseType(params.get('type'));
  const subject = params.get('subject') ?? '';
  const department = params.get('department') ?? '';
  const session = params.get('session') ?? '';
  const q = params.get('q') ?? '';
  const page = readPageParam(params.get('page'));

  const feedPath = `/posts${queryString({
    sort,
    type: type === 'all' ? undefined : type,
    subject: subject || undefined,
    department: department || undefined,
    session: session || undefined,
    q: q || undefined,
    page,
    limit: PAGE_SIZE,
  })}`;

  const feed = useApiResource<FeedResponse>(feedPath);
  useClampPage(page, feed.data?.pagination.totalPages);

  const activeSubject = structure.data?.subjects.find(
    (item) => item.slug === subject || item.id === subject,
  );
  const activeDepartment = structure.data?.departments.find((item) => item.slug === department);
  const activeSession = structure.data?.sessions.find(
    (item) => item.id === session || item.name === session,
  );
  const hasFilters = Boolean(subject || department || session || q || type !== 'all');
  const canPost = Boolean(user?.permissions.canParticipate);
  const promptTarget = !user
    ? `/login?next=${encodeURIComponent('/new')}`
    : canPost
      ? '/new'
      : '/onboarding';
  const promptText = !user
    ? 'Sign in to ask a question, start a discussion, or share what you know.'
    : canPost
      ? 'What would you like to share with the UIU community?'
      : 'Finish verification to start posting to the community.';

  const update = useCallback(
    (updates: Record<string, string | undefined>, resetPage = true) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(updates)) {
        if (!value || value === 'all') next.delete(key);
        else next.set(key, value);
      }
      if (resetPage) next.delete('page');
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const onPage = useCallback(
    (nextPage: number) => {
      const next = new URLSearchParams(params);
      next.set('page', String(nextPage));
      setParams(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [params, setParams],
  );

  const subjectOptions = useMemo(
    () => [...(structure.data?.subjects ?? [])].sort((a, b) => a.code.localeCompare(b.code)),
    [structure.data?.subjects],
  );

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Qonnect · UIU"
        title="The academic feed"
        lede="Questions, explanations, discussions, and study images from the UIU community — ordered by recency or transparent community engagement."
      />

      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.composerPrompt} aria-label="Start a post">
            <div className={styles.promptTop}>
              {user ? (
                <Avatar name={user.displayName} size="sm" />
              ) : (
                <span className={styles.promptIcon} aria-hidden="true">
                  <PenLine size={17} />
                </span>
              )}
              <Link to={promptTarget} className={styles.promptField}>
                {promptText}
              </Link>
            </div>
            {canPost ? (
              <div className={styles.promptActions} role="group" aria-label="Start a specific post">
                {PROMPT_ACTIONS.map((action) => {
                  const Icon = POST_TYPE_ICON[action.type];
                  return (
                    <Link
                      key={action.type}
                      to={`/new?type=${action.type}`}
                      className={styles.promptAction}
                    >
                      <Icon size={14} strokeWidth={1.9} aria-hidden="true" />
                      {action.label}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </section>

          <div className={styles.toolbar}>
            <ScrollableTabs className={styles.typeTabs} ariaLabel="Filter by post type">
              {TYPE_TABS.map((tab) => {
                const Icon = tab.value === 'all' ? LayoutList : POST_TYPE_ICON[tab.value];
                return (
                  <button
                    key={tab.value}
                    type="button"
                    className={type === tab.value ? `${styles.typeTab} ${styles.typeActive}` : styles.typeTab}
                    onClick={() => update({ type: tab.value === 'all' ? undefined : tab.value })}
                    aria-pressed={type === tab.value}
                  >
                    <Icon size={14} strokeWidth={1.9} aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
            </ScrollableTabs>

            <div className={styles.sort} role="group" aria-label="Feed order">
              {FEED_SORTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={sort === value ? `${styles.sortButton} ${styles.sortActive}` : styles.sortButton}
                  onClick={() => update({ sort: value === 'latest' ? undefined : value })}
                  aria-pressed={sort === value}
                >
                  {value === 'latest' ? 'Latest' : 'Popular'}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.filterBar}>
            <label className={styles.selectWrap}>
              <span className="srOnly">Filter by subject</span>
              <select
                value={activeSubject?.slug ?? ''}
                onChange={(event) => update({ subject: event.target.value || undefined })}
                className={styles.select}
              >
                <option value="">All subjects</option>
                {subjectOptions.map((item) => (
                  <option key={item.id} value={item.slug}>
                    {item.code} — {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.selectWrap}>
              <span className="srOnly">Filter by academic session</span>
              <select
                value={activeSession?.id ?? ''}
                onChange={(event) => update({ session: event.target.value || undefined })}
                className={styles.select}
              >
                <option value="">All sessions</option>
                {(structure.data?.sessions ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <span className={styles.feedNote}>
              {sort === 'popular'
                ? 'Popular ranks engagement and recency — never academic correctness.'
                : 'Newest posts first, with a stable tie-breaker.'}
            </span>
            {hasFilters ? (
              <button
                type="button"
                className={styles.clearFilters}
                onClick={() => {
                  setParams(new URLSearchParams(), { replace: true });
                }}
              >
                <X size={13} aria-hidden="true" />
                Clear filters
              </button>
            ) : null}
          </div>

          {hasFilters ? (
            <div className={styles.activeFilters} role="group" aria-label="Active filters">
              <SlidersHorizontal size={13} aria-hidden="true" />
              {activeDepartment ? <span>{activeDepartment.code}</span> : null}
              {activeSubject ? <span>{activeSubject.code}</span> : null}
              {session ? <span>{activeSession?.name ?? session}</span> : null}
              {q ? <span>“{q}”</span> : null}
              {type !== 'all' ? <span>{POST_TYPE_META[type].plural}</span> : null}
            </div>
          ) : null}

          <div className={styles.feed} aria-busy={feed.loading}>
            {feed.loading ? (
              <>
                <Skeleton height={196} />
                <Skeleton height={168} />
                <Skeleton height={218} />
              </>
            ) : null}

            {!feed.loading && feed.error ? (
              <ErrorState message={feed.error.message} onRetry={feed.reload} />
            ) : null}

            {!feed.loading && !feed.error && feed.data?.posts.length === 0 ? (
              <EmptyState
                title="No posts match this view yet"
                body="Try a different subject or clear the filters. If this subject is quiet, your question could be the first useful contribution."
                action={{ to: '/new', label: 'Write the first post' }}
                icon={<BookOpenCheck size={20} />}
              />
            ) : null}

            {!feed.loading && !feed.error
              ? feed.data?.posts.map((post) => <PostCard key={post.id} post={post} />)
              : null}
          </div>

          {feed.data ? (
            <Pagination
              page={feed.data.pagination.page}
              totalPages={feed.data.pagination.totalPages}
              total={feed.data.pagination.total}
              onPage={onPage}
            />
          ) : null}
        </div>

        <aside className={styles.aside} aria-label="Academic context">
          <section className={styles.asideCard}>
            <SectionLabel>Academic hub</SectionLabel>
            <h2 className={styles.asideTitle}>Browse by subject</h2>
            {structure.loading ? <Skeleton height={160} /> : null}
            {structure.data ? (
              <ul className={styles.subjectList}>
                {[...structure.data.subjects]
                  .sort((a, b) => (b.postCount ?? 0) - (a.postCount ?? 0))
                  .slice(0, 6)
                  .map((item) => (
                    <li key={item.id}>
                      <Link to={`/subjects/${item.slug}`} className={styles.subjectItem}>
                        <span>
                          <span className={styles.subjectCode}>{item.code}</span>
                          <span className={styles.subjectName}>{item.name}</span>
                        </span>
                        <span className={styles.subjectCount}>
                          {item.postCount ?? 0}
                          <span className="srOnly">
                            {' '}
                            {item.postCount === 1 ? 'post' : 'posts'}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            ) : null}
            <Link to="/subjects" className={styles.asideLink}>
              View all subjects
            </Link>
          </section>

          <section className={styles.trustCard}>
            <SectionLabel>Reading the signals</SectionLabel>
            <h2 className={styles.asideTitle}>What each marker means</h2>
            <ul className={styles.trustList}>
              <li>
                <ArrowUp size={15} aria-hidden="true" />
                <span>
                  <strong>Upvotes</strong>
                  Community engagement. Never academic correctness.
                </span>
              </li>
              <li>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>
                  <strong>Accepted answer</strong>
                  Selected by the person who asked the question.
                </span>
              </li>
              <li>
                <BadgeCheck size={15} aria-hidden="true" />
                <span>
                  <strong>Faculty verified</strong>
                  Reviewed by an approved UIU faculty member.
                </span>
              </li>
            </ul>
            <p className={styles.trustFoot}>
              Answer evaluation is separate again: peers can mark an answer correct
              or request a correction with an explanation.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
