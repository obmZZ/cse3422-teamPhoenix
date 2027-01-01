import type {
  Answer,
  Comment,
  CurrentUser,
  FacultyStatus,
  FeedResponse,
  FeedSort,
  PostDetail,
  PostImage,
  PostSummary,
  PostType,
  UserRole,
} from '@qonnect/shared';
import type { Db, DbClient } from '../db/index.js';
import { mapAuthor, toIso, type AuthorRow, type DateLike } from '../lib/identity.js';
import { mediaUrls } from '../lib/images.js';
import { escapeLike } from '../lib/sql.js';

type Numeric = number | string;

interface PostRow {
  id: string;
  type: PostType;
  title: string;
  body: string;
  status: 'published' | 'hidden' | 'removed';
  is_edited: boolean;
  created_at: DateLike;
  updated_at: DateLike;
  accepted_answer_id: string | null;
  author_id: string;
  author_handle: string;
  author_display_name: string;
  author_role: PostSummary['author']['role'];
  author_faculty_status: PostSummary['author']['facultyStatus'];
  subject_id: string;
  subject_slug: string;
  subject_code: string;
  subject_name: string;
  session_id: string | null;
  session_name: string | null;
  session_term: string | null;
  session_year: number | null;
  has_upvoted: boolean;
  upvote_count: Numeric;
  comment_count: Numeric;
  answer_count: Numeric;
  is_accepted: boolean;
  has_faculty_verified_answer: boolean;
  total_count?: Numeric;
}

interface MediaRow {
  id: string;
  post_id: string;
  width: Numeric;
  height: Numeric;
  mime_type: string;
  alt_text: string;
  sort_order: Numeric;
}

interface TagRow {
  post_id: string;
  label: string;
}

interface AnswerRow extends AuthorRow {
  id: string;
  post_id: string;
  body: string;
  status: 'published' | 'hidden' | 'removed';
  is_faculty_verified: boolean;
  faculty_verified_at: DateLike;
  faculty_verification_note: string | null;
  is_edited: boolean;
  created_at: DateLike;
  updated_at: DateLike;
  verifier_id: string | null;
  verifier_handle: string | null;
  verifier_display_name: string | null;
  verifier_role: UserRole | null;
  verifier_faculty_status: FacultyStatus | null;
  correct_count: Numeric;
  incorrect_count: Numeric;
  current_verdict: 'correct' | 'incorrect' | null;
  current_explanation: string | null;
}

interface CommentRow extends AuthorRow {
  id: string;
  body: string;
  status: 'published' | 'hidden' | 'removed';
  created_at: DateLike;
}

interface ListOptions {
  sort: FeedSort;
  type?: PostType;
  subject?: string;
  department?: string;
  session?: string;
  author?: string;
  q?: string;
  page: number;
  limit: number;
}

/** The popular score is transparent engagement recency, not academic quality. */
const POPULARITY_EXPRESSION = `
  (
    (SELECT COUNT(*)::numeric FROM post_upvotes pu WHERE pu.post_id = p.id) * 1.0
    + (SELECT COUNT(*)::numeric FROM comments pc WHERE pc.post_id = p.id AND pc.status = 'published') * 0.55
    + (SELECT COUNT(*)::numeric FROM answers pa WHERE pa.post_id = p.id AND pa.status = 'published') * 0.8
    + CASE WHEN p.accepted_answer_id IS NOT NULL THEN 2.0 ELSE 0 END
  ) / POWER(
    GREATEST(EXTRACT(EPOCH FROM (now() - p.created_at)) / 3600, 0) + 2,
    1.35
  )
`;

const POST_FROM = `
    FROM posts p
    JOIN users u ON u.id = p.author_id
    JOIN subjects s ON s.id = p.subject_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN academic_sessions ses ON ses.id = p.academic_session_id
  `;

function postSelect(includePopularity: boolean): string {
  return `
    SELECT
      p.id, p.type, p.title, p.body, p.status, p.is_edited,
      p.created_at, p.updated_at, p.accepted_answer_id,
      p.author_id,
      u.handle AS author_handle,
      u.display_name AS author_display_name,
      u.role AS author_role,
      u.faculty_status AS author_faculty_status,
      s.id AS subject_id,
      s.slug AS subject_slug,
      s.code AS subject_code,
      s.name AS subject_name,
      ses.id AS session_id,
      ses.name AS session_name,
      ses.term AS session_term,
      ses.year AS session_year,
      EXISTS (
        SELECT 1 FROM post_upvotes pu
        WHERE pu.post_id = p.id AND pu.user_id = $1
      ) AS has_upvoted,
      (SELECT COUNT(*)::int FROM post_upvotes pu WHERE pu.post_id = p.id) AS upvote_count,
      (SELECT COUNT(*)::int FROM comments c
        WHERE c.post_id = p.id AND c.status = 'published') AS comment_count,
      (SELECT COUNT(*)::int FROM answers a
        WHERE a.post_id = p.id AND a.status = 'published') AS answer_count,
      EXISTS (
        SELECT 1 FROM answers a
        WHERE a.id = p.accepted_answer_id AND a.status = 'published'
      ) AS is_accepted,
      EXISTS (
        SELECT 1 FROM answers a
        WHERE a.post_id = p.id AND a.status = 'published' AND a.is_faculty_verified = TRUE
      ) AS has_faculty_verified_answer,
      COUNT(*) OVER()::int AS total_count,
      ${includePopularity ? `${POPULARITY_EXPRESSION} AS popularity` : '0::numeric AS popularity'}
    ${POST_FROM}
  `;
}

function excerptFrom(body: string, max = 260): string {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_>`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  return `${plain.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

function sessionOf(row: PostRow): PostSummary['academicSession'] {
  if (!row.session_id || !row.session_name || !row.session_term || row.session_year === null) {
    return null;
  }
  return {
    id: row.session_id,
    name: row.session_name,
    term: row.session_term,
    year: Number(row.session_year),
  };
}

function baseSummary(row: PostRow, images: PostImage[], tags: string[]): PostSummary {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    excerpt: excerptFrom(row.body),
    author: {
      id: row.author_id,
      handle: row.author_handle,
      displayName: row.author_display_name,
      role: row.author_role,
      facultyStatus: row.author_faculty_status,
    },
    subject: {
      id: row.subject_id,
      slug: row.subject_slug,
      code: row.subject_code,
      name: row.subject_name,
    },
    academicSession: sessionOf(row),
    images,
    tags,
    upvoteCount: Number(row.upvote_count),
    commentCount: Number(row.comment_count),
    answerCount: Number(row.answer_count),
    hasUpvoted: Boolean(row.has_upvoted),
    isAccepted: Boolean(row.is_accepted),
    hasFacultyVerifiedAnswer: Boolean(row.has_faculty_verified_answer),
    status: row.status,
    isEdited: row.is_edited,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

/**
 * Attach media and tags in two batched queries. This keeps feed rendering
 * constant-query regardless of how many posts are on the page.
 */
export async function hydratePosts(db: DbClient, rows: PostRow[]): Promise<PostSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map((_, index) => `$${index + 1}`).join(', ');

  const [mediaResult, tagsResult] = await Promise.all([
    db.query<MediaRow>(
      `SELECT id, post_id, width, height, mime_type, alt_text, sort_order
       FROM media
       WHERE post_id IN (${placeholders})
       ORDER BY sort_order ASC, created_at ASC`,
      ids,
    ),
    db.query<TagRow>(
      `SELECT pt.post_id, t.label
       FROM post_tags pt
       JOIN tags t ON t.id = pt.tag_id
       WHERE pt.post_id IN (${placeholders})
       ORDER BY t.label ASC`,
      ids,
    ),
  ]);

  const images = new Map<string, PostImage[]>();
  for (const media of mediaResult.rows) {
    const urls = mediaUrls(media.id);
    const list = images.get(media.post_id) ?? [];
    list.push({
      id: media.id,
      url: urls.url,
      thumbUrl: urls.thumbUrl,
      altText: media.alt_text,
      width: Number(media.width),
      height: Number(media.height),
      mimeType: media.mime_type,
    });
    images.set(media.post_id, list);
  }

  const tags = new Map<string, string[]>();
  for (const tag of tagsResult.rows) {
    const list = tags.get(tag.post_id) ?? [];
    list.push(tag.label);
    tags.set(tag.post_id, list);
  }

  return rows.map((row) => baseSummary(row, images.get(row.id) ?? [], tags.get(row.id) ?? []));
}

/** Public, paginated feed used by home, explore, subjects, and profiles. */
export async function listPosts(
  db: Db,
  options: ListOptions,
  viewer: CurrentUser | null,
): Promise<FeedResponse> {
  const values: unknown[] = [viewer?.id ?? null];
  const conditions = ["p.status = 'published'"];

  // Bind a value once and return its positional placeholder. Reusing the same
  // placeholder keeps dual comparisons (slug or id) correct and efficient.
  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };

  if (options.type) conditions.push(`p.type = ${bind(options.type)}`);
  if (options.subject) {
    const placeholder = bind(options.subject);
    conditions.push(`(s.slug = ${placeholder} OR s.id = ${placeholder})`);
  }
  if (options.department) conditions.push(`d.slug = ${bind(options.department)}`);
  if (options.session) {
    const placeholder = bind(options.session);
    conditions.push(`(ses.id = ${placeholder} OR ses.name = ${placeholder})`);
  }
  if (options.author) {
    const placeholder = bind(options.author);
    conditions.push(`(u.handle = ${placeholder} OR u.id = ${placeholder})`);
  }
  if (options.q) {
    const placeholder = bind(`%${escapeLike(options.q)}%`);
    conditions.push(`(
      p.title ILIKE ${placeholder} ESCAPE '\\' OR p.body ILIKE ${placeholder} ESCAPE '\\'
      OR s.name ILIKE ${placeholder} ESCAPE '\\' OR s.code ILIKE ${placeholder} ESCAPE '\\'
      OR u.display_name ILIKE ${placeholder} ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM post_tags pt
        JOIN tags t ON t.id = pt.tag_id
        WHERE pt.post_id = p.id AND t.label ILIKE ${placeholder} ESCAPE '\\'
      )
    )`);
  }

  const finalWhere = conditions.join(' AND ');
  const filterValues = [...values];

  const orderBy =
    options.sort === 'popular'
      ? 'ORDER BY popularity DESC, p.created_at DESC, p.id DESC'
      : 'ORDER BY p.created_at DESC, p.id DESC';

  const offset = (options.page - 1) * options.limit;
  values.push(options.limit, offset);
  const limitIndex = values.length - 1;
  const offsetIndex = values.length;

  const result = await db.query<PostRow>(
    `${postSelect(options.sort === 'popular')}
     WHERE ${finalWhere}
     ${orderBy}
     LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    values,
  );

  let total = Number(result.rows[0]?.total_count ?? 0);
  // A window count disappears when OFFSET lands past the final row. Run one
  // bounded count query in that case so an empty deep page still reports the
  // real total promised by the API contract.
  if (result.rows.length === 0 && options.page > 1) {
    const countResult = await db.query<{ total: Numeric }>(
      `SELECT COUNT(*)::int AS total
       ${POST_FROM}
       WHERE ${finalWhere} AND ($1::text IS NULL OR TRUE)`,
      filterValues,
    );
    total = Number(countResult.rows[0]?.total ?? 0);
  }
  const posts = await hydratePosts(db, result.rows);

  return {
    posts,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
    feed: options.sort,
  };
}

function mapAnswer(row: AnswerRow, viewer: CurrentUser | null, postAuthorId: string, postAcceptedId: string | null): Answer {
  const isAuthor = viewer?.id === row.author_id;
  const isPublished = row.status === 'published';
  const verifiedBy =
    row.verifier_id &&
    row.verifier_handle &&
    row.verifier_display_name &&
    row.verifier_role &&
    row.verifier_faculty_status
      ? {
          id: row.verifier_id,
          handle: row.verifier_handle,
          displayName: row.verifier_display_name,
          role: row.verifier_role,
          facultyStatus: row.verifier_faculty_status,
        }
      : null;

  return {
    id: row.id,
    postId: row.post_id,
    body: row.body,
    author: mapAuthor(row),
    status: row.status,
    isAccepted: postAcceptedId === row.id && isPublished,
    isFacultyVerified: row.is_faculty_verified && isPublished,
    facultyVerifiedAt: toIso(row.faculty_verified_at),
    facultyVerifiedBy: verifiedBy,
    facultyVerificationNote: row.faculty_verification_note ?? null,
    evaluation: {
      correctCount: Number(row.correct_count),
      incorrectCount: Number(row.incorrect_count),
      currentUserVerdict: row.current_verdict ?? null,
      currentUserExplanation: row.current_explanation ?? null,
      canEvaluate: Boolean(viewer?.permissions.canParticipate) && !isAuthor && isPublished,
    },
    isEdited: row.is_edited,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
    canEdit: Boolean(viewer && isAuthor && viewer.permissions.canParticipate) && isPublished,
    canFacultyVerify:
      Boolean(viewer?.permissions.canFacultyVerify) && isPublished && !isAuthor,
    canAccept:
      Boolean(viewer && viewer.id === postAuthorId && viewer.permissions.canParticipate) &&
      !isAuthor &&
      isPublished &&
      postAcceptedId !== row.id,
  };
}

function mapComment(row: CommentRow, viewer: CurrentUser | null): Comment {
  const isAuthor = viewer?.id === row.author_id;
  return {
    id: row.id,
    body: row.body,
    author: mapAuthor(row),
    status: row.status,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    canEdit: false,
    canDelete:
      Boolean((isAuthor || viewer?.permissions.canModerate) && viewer?.permissions.canParticipate) &&
      row.status === 'published',
  };
}

/** Load a full post with its structured answers and flat discussion comments. */
export async function getPostDetail(
  db: Db,
  postId: string,
  viewer: CurrentUser | null,
): Promise<PostDetail | null> {
  const result = await db.query<PostRow>(
    `${postSelect(false)}
     WHERE p.id = $2
     LIMIT 1`,
    [viewer?.id ?? null, postId],
  );
  const row = result.rows[0];
  if (!row) return null;

  const canModerate = Boolean(viewer?.permissions.canModerate);
  const isOwner = viewer?.id === row.author_id;
  if (row.status !== 'published' && !canModerate && !isOwner) return null;

  const [summaries, answersResult, commentsResult] = await Promise.all([
    hydratePosts(db, [row]),
    db.query<AnswerRow>(
      `SELECT
         a.*,
         au.handle AS author_handle,
         au.display_name AS author_display_name,
         au.role AS author_role,
         au.faculty_status AS author_faculty_status,
         fv.id AS verifier_id,
         fv.handle AS verifier_handle,
         fv.display_name AS verifier_display_name,
         fv.role AS verifier_role,
         fv.faculty_status AS verifier_faculty_status,
         (SELECT COUNT(*)::int FROM answer_evaluations ae
           WHERE ae.answer_id = a.id AND ae.verdict = 'correct') AS correct_count,
         (SELECT COUNT(*)::int FROM answer_evaluations ae
           WHERE ae.answer_id = a.id AND ae.verdict = 'incorrect') AS incorrect_count,
         (SELECT ae.verdict FROM answer_evaluations ae
           WHERE ae.answer_id = a.id AND ae.evaluator_id = $1 LIMIT 1) AS current_verdict,
         (SELECT ae.explanation FROM answer_evaluations ae
           WHERE ae.answer_id = a.id AND ae.evaluator_id = $1 LIMIT 1) AS current_explanation
       FROM answers a
       JOIN users au ON au.id = a.author_id
       LEFT JOIN users fv ON fv.id = a.faculty_verified_by
       WHERE a.post_id = $2 AND a.status = 'published'
       ORDER BY
         (a.id = (SELECT accepted_answer_id FROM posts WHERE id = $2)) DESC,
         a.is_faculty_verified DESC,
         correct_count DESC,
         a.created_at ASC`,
      [viewer?.id ?? null, postId],
    ),
    db.query<CommentRow>(
      `SELECT
         c.*,
         cu.handle AS author_handle,
         cu.display_name AS author_display_name,
         cu.role AS author_role,
         cu.faculty_status AS author_faculty_status
       FROM comments c
       JOIN users cu ON cu.id = c.author_id
       WHERE c.post_id = $1 AND c.status = 'published'
       ORDER BY c.created_at ASC`,
      [postId],
    ),
  ]);

  const summary = summaries[0];
  if (!summary) return null;

  const answers = answersResult.rows.map((answer) =>
    mapAnswer(answer, viewer, row.author_id, row.accepted_answer_id),
  );
  const acceptedAnswer = answers.find((answer) => answer.isAccepted) ?? null;

  return {
    ...summary,
    body: row.body,
    acceptedAnswerId: row.accepted_answer_id,
    acceptedAnswer,
    answers,
    comments: commentsResult.rows.map((comment) => mapComment(comment, viewer)),
    canEdit:
      Boolean(isOwner && viewer?.permissions.canParticipate) && row.status === 'published',
    canModerate,
  };
}

/** Reusable single-answer view for mutation responses. */
export async function getAnswerView(
  db: Db,
  answerId: string,
  viewer: CurrentUser | null,
): Promise<Answer | null> {
  const answer = await db.query<{ post_id: string; author_id: string }>(
    'SELECT post_id, author_id FROM answers WHERE id = $1',
    [answerId],
  );
  const base = answer.rows[0];
  if (!base) return null;
  const detail = await getPostDetail(db, base.post_id, viewer);
  return detail?.answers.find((item) => item.id === answerId) ?? null;
}
