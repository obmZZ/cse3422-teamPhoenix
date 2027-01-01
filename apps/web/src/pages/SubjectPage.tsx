import { useCallback, useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  HelpCircle,
  LayoutList,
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
  type Subject,
} from '@qonnect/shared';
import { useApiResource } from '../lib/useApiResource';
import { readPageParam, useClampPage } from '../lib/pageParams';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { queryString } from '../api/client';
import { PostCard } from '../components/PostCard';
import { POST_TYPE_ICON } from '../components/PostTypeTag';
import { ScrollableTabs } from '../components/ScrollableTabs';
import { EmptyState, ErrorState, SectionLabel, Skeleton } from '../components/ui';
import { Pagination } from '../components/Pagination';
import styles from './SubjectPage.module.css';

const TYPE_TABS: Array<{ value: PostType | 'all'; label: string }> = [
  { value: 'all', label: 'All posts' },
  ...POST_TYPES.map((type) => ({ value: type, label: POST_TYPE_META[type].plural })),
];

function parseType(value: string | null): PostType | 'all' {
  return POST_TYPES.includes(value as PostType) ? (value as PostType) : 'all';
}

function parseSort(value: string | null): FeedSort {
  return FEED_SORTS.includes(value as FeedSort) ? (value as FeedSort) : 'latest';
}

/**
 * A subject community is the course-level room of Qonnect. The page keeps the
 * subject's own identity at the top, and below it uses the same feed endpoint
 * and card language as the home feed so filters behave predictably.
 */
export function SubjectPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [params, setParams] = useSearchParams();
  const subject = useApiResource<{ subject: Subject }>(slug ? `/subjects/${slug}` : null);
  const structure = useAcademicStructure();
  const type = parseType(params.get('type'));
  const sort = parseSort(params.get('sort'));
  const page = readPageParam(params.get('page'));
  usePageTitle(subject.data?.subject.name ?? 'Subject');

  const feedPath = `/posts${queryString({
    subject: slug,
    type: type === 'all' ? undefined : type,
    sort,
    page,
    limit: PAGE_SIZE,
  })}`;
  const feed = useApiResource<FeedResponse>(feedPath);
  useClampPage(page, feed.data?.pagination.totalPages);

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

  const related = useMemo(() => {
    const current = subject.data?.subject;
    if (!current) return [];
    return (structure.data?.subjects ?? [])
      .filter(
        (item) =>
          item.department.id === current.department.id && item.id !== current.id,
      )
      .sort((a, b) => (b.postCount ?? 0) - (a.postCount ?? 0))
      .slice(0, 5);
  }, [subject.data?.subject, structure.data?.subjects]);

  if (subject.loading) {
    return (
      <div className={styles.loading}>
        <Skeleton height={52} />
        <Skeleton height={168} />
        <Skeleton height={220} />
      </div>
    );
  }

  if (subject.error) {
    return (
      <>
        <Link to="/subjects" className={styles.back}>
          <ArrowLeft size={14} aria-hidden="true" />
          All subjects
        </Link>
        <ErrorState message={subject.error.message} onRetry={subject.reload} />
      </>
    );
  }

  const view = subject.data?.subject;
  if (!view) return null;

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link to="/subjects">Subjects</Link>
        <span aria-hidden="true">/</span>
        <span>{view.department.code}</span>
        <span aria-hidden="true">/</span>
        <span>{view.code}</span>
      </nav>

      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>{view.department.name}</p>
          <div className={styles.codeRow}>
            <span className={styles.code}>{view.code}</span>
            <span className={styles.codeRule} aria-hidden="true" />
            <span className={styles.codeNote}>Subject community</span>
          </div>
          <h1 className={styles.title}>{view.name}</h1>
          <p className={styles.lede}>
            {view.description ??
              `Questions, explanations, discussions, and study images from ${view.code}.`}
          </p>
          <div className={styles.heroActions}>
            <Link to={`/new?subject=${view.slug}`} className={styles.primaryAction}>
              Ask or share in {view.code}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to={`/explore?q=${encodeURIComponent(view.code)}`} className={styles.secondaryAction}>
              Explore related posts
            </Link>
          </div>
        </div>

        <dl className={styles.facts}>
          <div>
            <dt>
              <BookOpen size={14} aria-hidden="true" />
              Published posts
            </dt>
            <dd>{view.postCount ?? 0}</dd>
          </div>
          <div>
            <dt>
              <HelpCircle size={14} aria-hidden="true" />
              Questions posted
            </dt>
            <dd>{view.questionCount ?? 0}</dd>
          </div>
          <div>
            <dt>Department</dt>
            <dd>{view.department.code}</dd>
          </div>
        </dl>
      </header>

      <div className={styles.layout}>
        <div className={styles.main}>
          <div className={styles.toolbar}>
            <ScrollableTabs className={styles.typeTabs} ariaLabel="Filter by post type">
              {TYPE_TABS.map((tab) => {
                const Icon = tab.value === 'all' ? LayoutList : POST_TYPE_ICON[tab.value];
                return (
                  <button
                    key={tab.value}
                    type="button"
                    className={
                      type === tab.value
                        ? `${styles.typeTab} ${styles.typeActive}`
                        : styles.typeTab
                    }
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
                  className={
                    sort === value
                      ? `${styles.sortButton} ${styles.sortActive}`
                      : styles.sortButton
                  }
                  onClick={() => update({ sort: value === 'latest' ? undefined : value })}
                  aria-pressed={sort === value}
                >
                  {value === 'latest' ? 'Latest' : 'Popular'}
                </button>
              ))}
            </div>
          </div>

          {type !== 'all' ? (
            <div className={styles.filterNote}>
              <SlidersHorizontal size={13} aria-hidden="true" />
              Showing {POST_TYPE_META[type].plural.toLowerCase()}
              <button type="button" onClick={() => update({ type: undefined })}>
                <X size={11} aria-hidden="true" />
                Clear
              </button>
            </div>
          ) : null}

          <div className={styles.feed} aria-busy={feed.loading}>
            {feed.loading ? (
              <>
                <Skeleton height={190} />
                <Skeleton height={170} />
              </>
            ) : null}

            {!feed.loading && feed.error ? (
              <ErrorState message={feed.error.message} onRetry={feed.reload} />
            ) : null}

            {!feed.loading && !feed.error && feed.data?.posts.length === 0 ? (
              <EmptyState
                title={`${view.code} is quiet right now`}
                body="Be the first to ask a question or share the explanation that helped a concept click."
                action={{ to: `/new?subject=${view.slug}`, label: `Write in ${view.code}` }}
                icon={<BookOpen size={20} />}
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

        <aside className={styles.aside} aria-label="Subject context">
          <section className={styles.asideCard}>
            <SectionLabel>Course context</SectionLabel>
            <h2 className={styles.asideTitle}>{view.department.name}</h2>
            <p className={styles.asideBody}>
              Every Qonnect post carries its subject and session, so an answer
              stays findable after the semester moves on.
            </p>
            <Link to="/subjects" className={styles.asideLink}>
              Browse all subjects
            </Link>
          </section>

          {related.length > 0 ? (
            <section className={styles.asideCard}>
              <SectionLabel>More in this department</SectionLabel>
              <ul className={styles.relatedList}>
                {related.map((item) => (
                  <li key={item.id}>
                    <Link to={`/subjects/${item.slug}`}>
                      <span className={styles.relatedCode}>{item.code}</span>
                      <span className={styles.relatedName}>{item.name}</span>
                      <span className={styles.relatedCount}>{item.postCount ?? 0}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className={`${styles.asideCard} ${styles.asideNote}`}>
            <p className={styles.noteEyebrow}>Subject etiquette</p>
            <p>
              Ask with the exact step that confuses you. Explain the reasoning,
              not only the result. Accept the answer that resolves the question.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
