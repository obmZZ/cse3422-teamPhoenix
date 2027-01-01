import { Link } from 'react-router';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Image as ImageIcon,
  MessagesSquare,
  ShieldCheck,
} from 'lucide-react';
import type { OverviewResponse, PostSummary } from '@qonnect/shared';
import { POST_TYPE_META, PRODUCT_TAGLINE } from '@qonnect/shared';
import { useApiResource } from '../lib/useApiResource';
import { formatNumber, timeAgo } from '../lib/format';
import { usePageTitle } from '../lib/hooks';
import { useAuth } from '../auth/AuthContext';
import { SiteHeader } from '../components/SiteHeader';
import { Logo } from '../components/Logo';
import { PostTypeTag } from '../components/PostTypeTag';
import { PostTrustMarkers } from '../components/PostTrustMarkers';
import { Avatar, SectionLabel, Skeleton } from '../components/ui';
import styles from './LandingPage.module.css';

/**
 * The public landing page is built from live community data. No invented
 * counts or decorative testimonials: stats, subjects, and the front-page post
 * all come from the API so the story matches the product behind it.
 */
export function LandingPage() {
  usePageTitle('Academic knowledge community for UIU students');
  const { user } = useAuth();
  const overview = useApiResource<OverviewResponse>('/public/overview');

  const stats = overview.data?.stats;
  const featured = overview.data?.featured ?? [];
  const front = featured[0];
  const more = featured.slice(1);

  return (
    <div className={styles.page}>
      <a className="skipLink" href="#main-content">
        Skip to content
      </a>
      <SiteHeader variant="marketing" />

      <main id="main-content">
        {/* Hero -------------------------------------------------------------- */}
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span className={styles.issueLine} aria-hidden="true" />
              UIU&apos;s academic knowledge community
            </p>
            <h1 className={styles.headline}>
              The answer you needed,
              <br />
              <em>written down properly.</em>
            </h1>
            <p className={styles.lede}>
              Qonnect is a student-led place to ask sharper questions, share
              explanations worth keeping, and find answers that carry the
              context of your course, semester, and classmates.
            </p>
            <div className={styles.heroActions}>
              {user ? (
                <Link to="/feed" className={styles.primaryAction}>
                  Open your feed
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/register" className={styles.primaryAction}>
                  Join with your UIU email
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
              <Link to="/explore" className={styles.secondaryAction}>
                Browse the community
              </Link>
            </div>
            <p className={styles.heroNote}>
              UIU email and student ID verification. Upvotes are engagement, not
              correctness. Student IDs stay private.
            </p>
          </div>

          <div className={styles.heroFeature} role="group" aria-label="Featured community post">
            <div className={styles.featureMasthead}>
              <span>From the community</span>
              <span className={styles.featureRule} aria-hidden="true" />
              <span>Live</span>
            </div>
            {overview.loading ? <Skeleton height={330} /> : null}
            {overview.error ? (
              <div className={styles.featureFallback}>
                <p>The live front page could not be loaded just now.</p>
                <button type="button" className={styles.inlineRetry} onClick={overview.reload}>
                  Try again
                </button>
              </div>
            ) : null}
            {front ? <FrontPagePost post={front} /> : null}
            {!overview.loading && !overview.error && !front ? (
              <div className={styles.featureFallback}>
                <p>The community is just getting started.</p>
                <Link to="/new" className={styles.inlineRetry}>
                  Write the first post
                </Link>
              </div>
            ) : null}
            <div className={styles.featureFooter}>
              <span>Real posts, answers, and academic context.</span>
              <Link to="/feed">
                The full feed <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Real metrics ------------------------------------------------------ */}
        <section className={styles.statsBand} aria-label="Community activity">
          <div className={styles.statsIntro}>
            <span className={styles.statsLabel}>Today on Qonnect</span>
            <p>Actual activity, counted from the community database.</p>
          </div>
          <dl className={styles.stats}>
            <div>
              <dt>Verified members</dt>
              <dd>{stats ? formatNumber(stats.members) : '—'}</dd>
            </div>
            <div>
              <dt>Published posts</dt>
              <dd>{stats ? formatNumber(stats.posts) : '—'}</dd>
            </div>
            <div>
              <dt>Answers shared</dt>
              <dd>{stats ? formatNumber(stats.answers) : '—'}</dd>
            </div>
            <div>
              <dt>Subjects</dt>
              <dd>{stats ? formatNumber(stats.subjects) : '—'}</dd>
            </div>
            <div>
              <dt>Faculty verified</dt>
              <dd>{stats ? formatNumber(stats.facultyVerified) : '—'}</dd>
            </div>
          </dl>
        </section>

        {/* How it works ------------------------------------------------------ */}
        <section className={styles.section} id="how-it-works">
          <div className={styles.sectionHead}>
            <div>
              <SectionLabel>The shape of the community</SectionLabel>
              <h2 className={styles.sectionTitle}>
                Four ways to <em>think together.</em>
              </h2>
            </div>
            <p className={styles.sectionLede}>
              Every format keeps its academic context attached, so a good answer
              remains useful long after the semester ends.
            </p>
          </div>
          <div className={styles.formatGrid}>
            <article className={styles.formatCard}>
              <span className={styles.formatIcon}>
                <HelpCircle size={20} aria-hidden="true" />
              </span>
              <span className={styles.formatIndex}>01</span>
              <h3>Questions</h3>
              <p>
                Ask with the course, session, and detail a classmate needs to
                help. Answers stay structured; follow-ups live in comments.
              </p>
            </article>
            <article className={styles.formatCard}>
              <span className={styles.formatIcon}>
                <MessagesSquare size={20} aria-hidden="true" />
              </span>
              <span className={styles.formatIndex}>02</span>
              <h3>Discussions</h3>
              <p>
                Open a subject conversation around a concept, a reading, or a
                study approach that deserves more than a quick reply.
              </p>
            </article>
            <article className={styles.formatCard}>
              <span className={styles.formatIcon}>
                <BookOpen size={20} aria-hidden="true" />
              </span>
              <span className={styles.formatIndex}>03</span>
              <h3>Knowledge</h3>
              <p>
                Write the explanation you wish existed: solved problems, study
                notes, worked derivations, or a clearer way to frame a topic.
              </p>
            </article>
            <article className={styles.formatCard}>
              <span className={styles.formatIcon}>
                <ImageIcon size={20} aria-hidden="true" />
              </span>
              <span className={styles.formatIndex}>04</span>
              <h3>Academic images</h3>
              <p>
                Share diagrams, lecture-board photos, charts, or handwritten
                work with a caption and accessible descriptions.
              </p>
            </article>
          </div>
        </section>

        {/* Trust ------------------------------------------------------------- */}
        <section className={styles.trustSection} id="trust">
          <div className={styles.trustInner}>
            <div className={styles.trustHead}>
              <SectionLabel tone="light">Trust, stated plainly</SectionLabel>
              <h2 className={styles.trustTitle}>
                Popular is not the same as <em>correct.</em>
              </h2>
              <p>
                Qonnect keeps every signal separate. You can see what the
                community engaged with, what the asker chose, and what an
                approved faculty member reviewed.
              </p>
            </div>
            <div className={styles.trustSignals}>
              <div className={styles.trustSignal}>
                <ShieldCheck size={21} aria-hidden="true" />
                <h3>Upvotes</h3>
                <p>Community engagement. A transparent popularity signal, never an academic grade.</p>
              </div>
              <div className={styles.trustSignal}>
                <CheckCircle2 size={21} aria-hidden="true" />
                <h3>Accepted answer</h3>
                <p>Chosen by the student who asked. One answer can hold this mark.</p>
              </div>
              <div className={styles.trustSignal}>
                <BadgeCheck size={21} aria-hidden="true" />
                <h3>Faculty verified</h3>
                <p>Reviewed by an approved UIU faculty member, with a recorded verifier and note.</p>
              </div>
            </div>
            <p className={styles.trustFootnote}>
              Correctness evaluation is a fourth, separate signal: active members
              can mark an answer correct, or ask for a correction with a required
              explanation.
            </p>
          </div>
        </section>

        {/* Front page -------------------------------------------------------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <div>
              <SectionLabel>On the front page</SectionLabel>
              <h2 className={styles.sectionTitle}>
                Recently <em>worth reading.</em>
              </h2>
            </div>
            <Link to="/feed" className={styles.textLink}>
              Browse the feed <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {overview.loading ? (
            <div className={styles.frontLoading}>
              <Skeleton height={280} />
              <Skeleton height={280} />
            </div>
          ) : null}

          {overview.data ? (
            <div className={styles.frontGrid}>
              {front ? (
                <Link to={`/posts/${front.id}`} className={styles.frontLead}>
                  <div className={styles.frontLeadMeta}>
                    <PostTypeTag type={front.type} />
                    <span>{front.subject.code}</span>
                  </div>
                  <h3>{front.title}</h3>
                  <p>{front.excerpt}</p>
                  <div className={styles.frontLeadAuthor}>
                    <Avatar name={front.author.displayName} size="sm" />
                    <span>
                      <strong>{front.author.displayName}</strong>
                      <span>
                        {timeAgo(front.createdAt)} · {front.subject.name}
                      </span>
                    </span>
                  </div>
                  <div className={styles.frontLeadFooter}>
                    <span>{front.upvoteCount} upvotes</span>
                    <span>{front.answerCount} answers</span>
                    <PostTrustMarkers post={front} />
                  </div>
                </Link>
              ) : null}

              <div className={styles.frontList}>
                {more.map((post) => (
                  <FrontListPost key={post.id} post={post} />
                ))}
                {more.length === 0 && front ? (
                  <div className={styles.listInvitation}>
                    <p>There is room for another good explanation here.</p>
                    <Link to="/feed">See what the community is asking</Link>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>

        {/* Subjects ---------------------------------------------------------- */}
        <section className={styles.section} id="subjects">
          <div className={styles.sectionHead}>
            <div>
              <SectionLabel>The UIU academic hub</SectionLabel>
              <h2 className={styles.sectionTitle}>
                Find your <em>course corner.</em>
              </h2>
            </div>
            <Link to="/subjects" className={styles.textLink}>
              All subjects <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className={styles.subjectGrid}>
            {overview.loading
              ? Array.from({ length: 4 }).map((_, index) => (
                  <Skeleton key={index} height={96} />
                ))
              : null}
            {overview.data?.subjects.map((subject, index) => (
              <Link
                key={subject.id}
                to={`/subjects/${subject.slug}`}
                className={styles.subjectRow}
              >
                <span className={styles.subjectNumber}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className={styles.subjectCopy}>
                  <span className={styles.subjectCode}>{subject.code}</span>
                  <strong>{subject.name}</strong>
                  <span className={styles.subjectDescription}>
                    {subject.description ?? subject.department.name}
                  </span>
                </span>
                <span className={styles.subjectMeta}>
                  <span>{subject.postCount ?? 0} posts</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* CTA --------------------------------------------------------------- */}
        <section className={styles.cta}>
          <div className={styles.ctaInner}>
            <p className={styles.ctaEyebrow}>The next useful answer starts here</p>
            <h2>
              Bring what you&apos;re studying.
              <br />
              <em>Leave something clearer.</em>
            </h2>
            <div className={styles.ctaActions}>
              {user ? (
                <Link to="/new" className={styles.ctaPrimary}>
                  Write a post
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/register" className={styles.ctaPrimary}>
                  Join Qonnect
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
              <Link to="/explore" className={styles.ctaSecondary}>
                Explore first
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <Logo />
            <p>{PRODUCT_TAGLINE}</p>
            <span>A student-led academic community for UIU.</span>
          </div>
          <nav className={styles.footerNav} aria-label="Footer">
            <div>
              <h2>Community</h2>
              <Link to="/feed">Home feed</Link>
              <Link to="/explore">Explore</Link>
              <Link to="/subjects">Subjects</Link>
            </div>
            <div>
              <h2>Account</h2>
              <Link to="/register">Join Qonnect</Link>
              <Link to="/login">Sign in</Link>
              <Link to="/onboarding">Verification status</Link>
            </div>
            <div>
              <h2>Signals</h2>
              <a href="#trust">How trust works</a>
              <a href="#how-it-works">Post formats</a>
              <Link to="/feed?sort=popular">Popular feed</Link>
            </div>
          </nav>
        </div>
        <div className={styles.footerFine}>
          <span>© {new Date().getFullYear()} Qonnect</span>
          <span>Not an official service of United International University.</span>
          <span>Student IDs are never displayed publicly.</span>
        </div>
      </footer>
    </div>
  );
}

/** Hero feature: the top item in the live popular feed. */
function FrontPagePost({ post }: { post: PostSummary }) {
  return (
    <div className={styles.featurePost}>
      <div className={styles.featurePostMeta}>
        <PostTypeTag type={post.type} large />
        <span className={styles.featureSubject}>
          {post.subject.code} · {post.subject.name}
        </span>
      </div>
      <Link to={`/posts/${post.id}`} className={styles.featureTitleLink}>
        <h2>{post.title}</h2>
      </Link>
      <p className={styles.featureExcerpt}>{post.excerpt}</p>
      <div className={styles.featureAuthor}>
        <Avatar name={post.author.displayName} size="sm" />
        <div>
          <span>{post.author.displayName}</span>
          <span>
            {post.academicSession?.name ?? 'UIU'} · {timeAgo(post.createdAt)}
          </span>
        </div>
      </div>
      <div className={styles.featureSignals}>
        <span>{post.upvoteCount} upvotes</span>
        <span>{post.answerCount} answers</span>
        <span>{post.commentCount} comments</span>
      </div>
    </div>
  );
}

function FrontListPost({ post }: { post: PostSummary }) {
  return (
    <Link to={`/posts/${post.id}`} className={styles.frontListPost}>
      <div className={styles.frontListTop}>
        <span className={styles.frontType}>{POST_TYPE_META[post.type].label}</span>
        <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
      </div>
      <h3>{post.title}</h3>
      <p>{post.excerpt}</p>
      <div className={styles.frontListFooter}>
        <span>{post.subject.code}</span>
        <span>{post.author.displayName}</span>
        <PostTrustMarkers post={post} />
        <ArrowRight size={14} aria-hidden="true" className={styles.frontArrow} />
      </div>
    </Link>
  );
}
