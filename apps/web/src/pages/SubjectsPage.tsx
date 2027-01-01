import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BookOpen, HelpCircle, Search, X } from 'lucide-react';
import { useAcademicStructure, usePageTitle } from '../lib/hooks';
import { ErrorState, PageHeader, Skeleton } from '../components/ui';
import { formatNumber } from '../lib/format';
import styles from './SubjectsPage.module.css';

/**
 * The academic directory groups every UIU subject under its department. It is
 * a real index rather than a marketing collage: counts come from published
 * posts, and each row links to a live subject community.
 */
export function SubjectsPage() {
  usePageTitle('Subjects');
  const structure = useAcademicStructure();
  const [query, setQuery] = useState('');
  const [activeDepartment, setActiveDepartment] = useState('all');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (structure.data?.subjects ?? []).filter((subject) => {
      if (activeDepartment !== 'all' && subject.department.id !== activeDepartment) {
        return false;
      }
      if (!needle) return true;
      return (
        subject.code.toLowerCase().includes(needle) ||
        subject.name.toLowerCase().includes(needle) ||
        (subject.description ?? '').toLowerCase().includes(needle)
      );
    });
  }, [structure.data?.subjects, query, activeDepartment]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const subject of filtered) {
      const list = map.get(subject.department.id) ?? [];
      list.push(subject);
      map.set(subject.department.id, list);
    }
    return map;
  }, [filtered]);

  const departments = useMemo(() => {
    const searching = query.trim().length > 0;
    return [...(structure.data?.departments ?? [])]
      .map((department) => ({
        ...department,
        subjects: (grouped.get(department.id) ?? []).sort((a, b) => a.code.localeCompare(b.code)),
      }))
      .filter(
        (department) =>
          department.subjects.length > 0 || (activeDepartment === 'all' && !searching),
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [structure.data?.departments, grouped, activeDepartment, query]);

  const totalPosts = (structure.data?.subjects ?? []).reduce(
    (sum, subject) => sum + (subject.postCount ?? 0),
    0,
  );

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Academic hub"
        title="Every subject, one shelf."
        lede="Browse the courses your classmates are asking about. Each subject keeps its own questions, explanations, discussions, and images together."
      />

      {structure.loading ? (
        <div className={styles.loading}>
          <Skeleton height={38} />
          <Skeleton height={220} />
          <Skeleton height={220} />
        </div>
      ) : null}

      {structure.error ? (
        <ErrorState message={structure.error.message} onRetry={structure.reload} />
      ) : null}

      {structure.data ? (
        <>
          <div className={styles.summary}>
            <div>
              <span className={styles.summaryNumber}>{structure.data.departments.length}</span>
              <span className={styles.summaryLabel}>Departments</span>
            </div>
            <div>
              <span className={styles.summaryNumber}>{structure.data.subjects.length}</span>
              <span className={styles.summaryLabel}>Subjects</span>
            </div>
            <div>
              <span className={styles.summaryNumber}>{formatNumber(totalPosts)}</span>
              <span className={styles.summaryLabel}>Published posts</span>
            </div>
            <p className={styles.summaryNote}>
              A subject page is a quiet room for one course: its questions,
              explanations, and study images, free of unrelated feed noise.
            </p>
          </div>

          <div className={styles.controls}>
            <div className={styles.searchWrap}>
              <Search size={16} aria-hidden="true" />
              <label className="srOnly" htmlFor="subject-search">
                Find a subject
              </label>
              <input
                id="subject-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find by course code or name…"
                autoComplete="off"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear subject search"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>

            <div className={styles.departmentFilter} role="group" aria-label="Filter by department">
              <button
                type="button"
                className={activeDepartment === 'all' ? styles.filterActive : styles.filter}
                onClick={() => setActiveDepartment('all')}
                aria-pressed={activeDepartment === 'all'}
              >
                All departments
              </button>
              {structure.data.departments.map((department) => (
                <button
                  key={department.id}
                  type="button"
                  className={
                    activeDepartment === department.id ? styles.filterActive : styles.filter
                  }
                  onClick={() => setActiveDepartment(department.id)}
                  aria-pressed={activeDepartment === department.id}
                >
                  {department.code}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className={styles.noResults}>
              <p>No subjects match that search.</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveDepartment('all');
                }}
              >
                Reset the directory
              </button>
            </div>
          ) : null}

          <div className={styles.directory}>
            {departments.map((department) => (
              <section
                key={department.id}
                className={styles.department}
                aria-labelledby={`department-${department.id}`}
              >
                <header className={styles.departmentHead}>
                  <div>
                    <p className={styles.departmentCode}>{department.code}</p>
                    <h2 id={`department-${department.id}`} className={styles.departmentName}>
                      {department.name}
                    </h2>
                  </div>
                  <span className={styles.departmentCount}>
                    {department.subjects.length}{' '}
                    {department.subjects.length === 1 ? 'subject' : 'subjects'}
                  </span>
                </header>

                <ul className={styles.subjectList}>
                  {department.subjects.map((subject) => (
                    <li key={subject.id}>
                      <Link to={`/subjects/${subject.slug}`} className={styles.subjectRow}>
                        <span className={styles.subjectCode}>{subject.code}</span>
                        <span className={styles.subjectCopy}>
                          <strong>{subject.name}</strong>
                          {subject.description ? (
                            <span className={styles.subjectDescription}>
                              {subject.description}
                            </span>
                          ) : null}
                        </span>
                        <span className={styles.subjectStats}>
                          <span>
                            <BookOpen size={12} aria-hidden="true" />
                            {subject.postCount ?? 0}
                            <span className="srOnly">
                              {' '}
                              {subject.postCount === 1 ? 'post' : 'posts'}
                            </span>
                          </span>
                          <span>
                            <HelpCircle size={12} aria-hidden="true" />
                            {subject.questionCount ?? 0}
                            <span className="srOnly">
                              {' '}
                              {subject.questionCount === 1 ? 'question' : 'questions'}
                            </span>
                          </span>
                        </span>
                        <ArrowRight size={15} className={styles.subjectArrow} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {(structure.data.sessions ?? []).length > 0 ? (
            <section className={styles.sessions} aria-labelledby="sessions-title">
              <div>
                <p className={styles.sessionsEyebrow}>Academic calendar</p>
                <h2 id="sessions-title" className={styles.sessionsTitle}>
                  Sessions on Qonnect
                </h2>
              </div>
              <ul>
                {structure.data.sessions.slice(0, 6).map((session) => (
                  <li key={session.id}>
                    <span>{session.name}</span>
                    {session.isCurrent ? <em>Current</em> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
