import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowUpRight,
  Compass,
  LayoutList,
  Search,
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
  type PublicUser,
} from '@qonnect/shared';
import { useApiResource } from '../lib/useApiResource';
import { readPageParam, useClampPage } from '../lib/pageParams';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { queryString } from '../api/client';
import { PostCard } from '../components/PostCard';
import { POST_TYPE_ICON } from '../components/PostTypeTag';
import { ScrollableTabs } from '../components/ScrollableTabs';
import { Avatar, EmptyState, ErrorState, PageHeader, RoleBadge, SectionLabel, Skeleton } from '../components/ui';
import { Pagination } from '../components/Pagination';
import { plural, formatNumber } from '../lib/format';
import styles from './ExplorePage.module.css';

const TYPE_TABS: Array<{ value: PostType | 'all'; label: string }> = [
  { value: 'all', label: 'Everything' },
  ...POST_TYPES.map((type) => ({ value: type, label: POST_TYPE_META[type].plural })),
];

function parseType(value: string | null): PostType | 'all' {
  return POST_TYPES.includes(value as PostType) ? (value as PostType) : 'all';
}

function parseSort(value: string | null): FeedSort {
  return FEED_SORTS.includes(value as FeedSort) ? (value as FeedSort) : 'latest';
}

/**
 * Explore combines the archive search, people search, and department browsing
 * on one page. Results come from the same feed and member endpoints as the rest
 * of the product, so nothing here is a bespoke search index that can drift.
 */
export function ExplorePage() {
  usePageTitle('Explore');
  const [params, setParams] = useSearchParams();
  const structure = useAcademicStructure();
  const q = params.get('q') ?? '';
  const type = parseType(params.get('type'));
  const sort = parseSort(params.get('sort'));
  const department = params.get('department') ?? '';
  const page = readPageParam(params.get('page'));
  const [draft, setDraft] = useState(q);

  // Top-navbar search and browser history can change ?q=. Mirror the URL so
  // the field never shows a stale previous query.
  useEffect(() => {
    setDraft(q);
  }, [q]);

  const postsPath = `/posts${queryString({
    q: q || undefined,
    type: type === 'all' ? undefined : type,
    sort,
    department: department || undefined,
    page,
    limit: PAGE_SIZE,
  })}`;
  const posts = useApiResource<FeedResponse>(postsPath);
  useClampPage(page, posts.data?.pagination.totalPages);
  const people = useApiResource<{ users: PublicUser[] }>(
    `/users${queryString({ q: q || undefined, limit: 6 })}`,
  );

  const activeDepartment = structure.data?.departments.find((item) => item.slug === department);
  const hasQuery = Boolean(q || type !== 'all' || department);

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

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update({ q: draft.trim() || undefined });
  }

  const onPage = useCallback(
    (nextPage: number) => {
      const next = new URLSearchParams(params);
      next.set('page', String(nextPage));
      setParams(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [params, setParams],
  );

  const departments = useMemo(
    () => [...(structure.data?.departments ?? [])].sort((a, b) => a.code.localeCompare(b.code)),
    [structure.data?.departments],
  );

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="The archive"
        title="Explore Qonnect"
        lede="Search questions, explanations, discussions, study images, and the people behind them. Every result is live community content with its course context attached."
      />

      <form className={styles.searchBar} role="search" onSubmit={submitSearch}>
        <Search size={19} aria-hidden="true" />
        <label className="srOnly" htmlFor="explore-search">
          Search Qonnect
        </label>
        <input
          id="explore-search"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Search a concept, course code, or classmate…"
          autoComplete="off"
        />
        {draft ? (
          <button
            type="button"
            className={styles.clearInput}
            onClick={() => {
              setDraft('');
              update({ q: undefined });
            }}
            aria-label="Clear search"
          >
            <X size={15} />
          </button>
        ) : null}
        <button type="submit" className={styles.searchButton}>
          Search
        </button>
      </form>

      {q ? (
        <p className={styles.resultSummary} role="status">
          Results for <strong>“{q}”</strong>
          {posts.data ? ` · ${plural(posts.data.pagination.total, 'post')}` : null}
        </p>
      ) : null}

      <div className={styles.layout}>
        <div className={styles.main}>
          {!hasQuery ? (
            <section className={styles.departments} aria-labelledby="departments-title">
              <div className={styles.departmentsHead}>
                <div>
                  <SectionLabel>Academic structure</SectionLabel>
                  <h2 id="departments-title" className={styles.sectionTitle}>
                    Browse by department
                  </h2>
                </div>
                <Link to="/subjects" className={styles.textLink}>
                  All subjects <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
              <div className={styles.departmentGrid}>
                {structure.loading
                  ? Array.from({ length: 4 }).map((_, index) => (
                      <Skeleton key={index} height={86} />
                    ))
                  : null}
                {departments.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.departmentCard}
                    onClick={() => update({ department: item.slug, q: undefined })}
                  >
                    <span className={styles.departmentCode}>{item.code}</span>
                    <span className={styles.departmentName}>{item.name}</span>
                    <span className={styles.departmentCount}>
                      {item.subjectCount ?? 0} subjects
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <div className={styles.toolbar}>
            <ScrollableTabs className={styles.typeTabs} ariaLabel="Filter results by post type">
              {TYPE_TABS.map((tab) => {
                const Icon =
                  tab.value === 'all' ? LayoutList : POST_TYPE_ICON[tab.value];
                return (
                  <button
                    key={tab.value}
                    type="button"
                    className={
                      type === tab.value
                        ? `${styles.typeTab} ${styles.typeActive}`
                        : styles.typeTab
                    }
                    onClick={() =>
                      update({ type: tab.value === 'all' ? undefined : tab.value })
                    }
                    aria-pressed={type === tab.value}
                  >
                    <Icon size={14} strokeWidth={1.9} aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
            </ScrollableTabs>

            <div className={styles.sort} role="group" aria-label="Result order">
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

          {activeDepartment || type !== 'all' ? (
            <div className={styles.filters} role="group" aria-label="Active filters">
              <SlidersHorizontal size={13} aria-hidden="true" />
              {activeDepartment ? (
                <button type="button" onClick={() => update({ department: undefined })}>
                  {activeDepartment.code}
                  <X size={11} aria-hidden="true" />
                </button>
              ) : null}
              {type !== 'all' ? (
                <button type="button" onClick={() => update({ type: undefined })}>
                  {POST_TYPE_META[type].plural}
                  <X size={11} aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                className={styles.clearAll}
                onClick={() => update({ type: undefined, department: undefined, q: undefined })}
              >
                Clear all
              </button>
            </div>
          ) : null}

          <div className={styles.results} aria-busy={posts.loading}>
            {posts.loading ? (
              <>
                <Skeleton height={190} />
                <Skeleton height={164} />
                <Skeleton height={212} />
              </>
            ) : null}

            {!posts.loading && posts.error ? (
              <ErrorState message={posts.error.message} onRetry={posts.reload} />
            ) : null}

            {!posts.loading && !posts.error && posts.data?.posts.length === 0 ? (
              <EmptyState
                title={q ? `No posts match “${q}”` : 'Nothing in this view yet'}
                body={
                  q
                    ? 'Try the course code or a shorter phrase. You can also browse the subject directly.'
                    : 'Clear the filters, or write the post that starts this conversation.'
                }
                action={{ to: '/new', label: 'Write a post' }}
                icon={<Compass size={20} />}
              />
            ) : null}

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

        <aside className={styles.aside} aria-label="People and subjects">
          <section className={styles.peopleCard}>
            <SectionLabel>{q ? 'People matching your search' : 'Members to know'}</SectionLabel>
            {people.loading ? <Skeleton height={140} /> : null}
            {!people.loading && people.data ? (
              <ul className={styles.peopleList}>
                {people.data.users.map((person) => (
                  <li key={person.id}>
                    <Link to={`/u/${person.handle}`} className={styles.person}>
                      <Avatar name={person.displayName} size="sm" />
                      <span className={styles.personCopy}>
                        <span className={styles.personName}>
                          {person.displayName}
                          <RoleBadge
                            role={person.role}
                            facultyStatus={person.facultyStatus}
                          />
                        </span>
                        <span className={styles.personMeta}>
                          @{person.handle}
                          {person.department ? ` · ${person.department.code}` : ''}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
                {people.data.users.length === 0 ? (
                  <li className={styles.peopleEmpty}>
                    No members match that name yet.
                  </li>
                ) : null}
              </ul>
            ) : null}
          </section>

          <section className={styles.subjectCard}>
            <SectionLabel>Popular destinations</SectionLabel>
            <h2 className={styles.asideTitle}>Subjects with activity</h2>
            {structure.loading ? <Skeleton height={150} /> : null}
            {structure.data ? (
              <ul className={styles.subjectList}>
                {[...structure.data.subjects]
                  .sort((a, b) => (b.postCount ?? 0) - (a.postCount ?? 0))
                  .slice(0, 7)
                  .map((subject) => (
                    <li key={subject.id}>
                      <Link to={`/subjects/${subject.slug}`}>
                        <span className={styles.subjectCode}>{subject.code}</span>
                        <span className={styles.subjectName}>{subject.name}</span>
                        <span className={styles.subjectCount}>
                          {formatNumber(subject.postCount ?? 0)}
                          <span className="srOnly">
                            {' '}
                            {subject.postCount === 1 ? 'post' : 'posts'}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            ) : null}
            <Link to="/subjects" className={styles.asideLink}>
              Browse the full academic hub
            </Link>
          </section>

          <section className={styles.askCard}>
            <p className={styles.askEyebrow}>Search is not enough?</p>
            <p className={styles.askTitle}>Ask the question your course needs.</p>
            <Link to="/new" className={styles.askLink}>
              Start a post
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
