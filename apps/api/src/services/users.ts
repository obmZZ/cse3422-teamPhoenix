import type { ProfileAnswer, ProfileResponse, PublicUser } from '@qonnect/shared';
import type { Db } from '../db/index.js';
import {
  mapPublicUser,
  USER_CONTEXT_SELECT,
  type DateLike,
  type UserRow,
} from '../lib/identity.js';
import { escapeLike } from '../lib/sql.js';

/** Auth and profile lookups share the joined user context query. */
export async function findUserRowByEmail(db: Db, email: string): Promise<UserRow | null> {
  const result = await db.query<UserRow>(`${USER_CONTEXT_SELECT} WHERE u.email = $1 LIMIT 1`, [email]);
  return result.rows[0] ?? null;
}

export async function findUserRowById(db: Db, id: string): Promise<UserRow | null> {
  const result = await db.query<UserRow>(`${USER_CONTEXT_SELECT} WHERE u.id = $1 LIMIT 1`, [id]);
  return result.rows[0] ?? null;
}

export async function findUserRowByHandle(db: Db, handle: string): Promise<UserRow | null> {
  const result = await db.query<UserRow>(`${USER_CONTEXT_SELECT} WHERE u.handle = $1 LIMIT 1`, [
    handle,
  ]);
  return result.rows[0] ?? null;
}

interface StatsRow {
  posts: number | string;
  answers: number | string;
  comments: number | string;
  upvotes_received: number | string;
  accepted_answers: number | string;
  faculty_verified_answers: number | string;
}

/** Public profile summary. Private account fields are never selected here. */
export async function getPublicProfile(db: Db, handle: string): Promise<ProfileResponse | null> {
  const row = await findUserRowByHandle(db, handle);
  if (!row || row.account_status !== 'active') return null;

  const stats = await db.query<StatsRow>(
    `SELECT
       (SELECT COUNT(*)::int FROM posts p
         WHERE p.author_id = $1 AND p.status = 'published') AS posts,
       (SELECT COUNT(*)::int FROM answers a
         JOIN posts p ON p.id = a.post_id
         WHERE a.author_id = $1 AND a.status = 'published' AND p.status = 'published') AS answers,
       (SELECT COUNT(*)::int FROM comments c
         JOIN posts p ON p.id = c.post_id
         WHERE c.author_id = $1 AND c.status = 'published' AND p.status = 'published') AS comments,
       (SELECT COUNT(*)::int FROM post_upvotes pu
         JOIN posts p ON p.id = pu.post_id
         WHERE p.author_id = $1 AND p.status = 'published') AS upvotes_received,
       (SELECT COUNT(*)::int FROM answers a
         JOIN posts p ON p.id = a.post_id
         WHERE a.author_id = $1 AND p.accepted_answer_id = a.id
           AND a.status = 'published' AND p.status = 'published') AS accepted_answers,
       (SELECT COUNT(*)::int FROM answers a
         JOIN posts p ON p.id = a.post_id
         WHERE a.author_id = $1 AND a.is_faculty_verified = TRUE
           AND a.status = 'published' AND p.status = 'published') AS faculty_verified_answers
     `,
    [row.id],
  );

  const numbers = stats.rows[0];
  return {
    user: mapPublicUser(row),
    stats: {
      posts: Number(numbers?.posts ?? 0),
      answers: Number(numbers?.answers ?? 0),
      comments: Number(numbers?.comments ?? 0),
      upvotesReceived: Number(numbers?.upvotes_received ?? 0),
      acceptedAnswers: Number(numbers?.accepted_answers ?? 0),
      facultyVerifiedAnswers: Number(numbers?.faculty_verified_answers ?? 0),
    },
  };
}

interface ProfileAnswerRow {
  id: string;
  body: string;
  created_at: DateLike;
  is_accepted: boolean;
  is_faculty_verified: boolean;
  correct_count: number | string;
  post_id: string;
  post_title: string;
  post_type: ProfileAnswer['postType'];
  subject_id: string;
  subject_slug: string;
  subject_code: string;
  subject_name: string;
}

/** Answers are a first-class public contribution, shown on the profile. */
export async function listProfileAnswers(db: Db, handle: string): Promise<ProfileAnswer[]> {
  const row = await findUserRowByHandle(db, handle);
  if (!row) return [];

  const result = await db.query<ProfileAnswerRow>(
    `SELECT
       a.id, a.body, a.created_at, a.is_faculty_verified,
       (p.accepted_answer_id = a.id) AS is_accepted,
       (SELECT COUNT(*)::int FROM answer_evaluations ae
         WHERE ae.answer_id = a.id AND ae.verdict = 'correct') AS correct_count,
       p.id AS post_id, p.title AS post_title, p.type AS post_type,
       s.id AS subject_id, s.slug AS subject_slug,
       s.code AS subject_code, s.name AS subject_name
     FROM answers a
     JOIN posts p ON p.id = a.post_id AND p.status = 'published'
     JOIN subjects s ON s.id = p.subject_id
     WHERE a.author_id = $1 AND a.status = 'published'
     ORDER BY a.created_at DESC
     LIMIT 30`,
    [row.id],
  );

  return result.rows.map((answer) => {
    const plain = answer.body.replace(/[#*_>`~-]/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      id: answer.id,
      excerpt: plain.length > 220 ? `${plain.slice(0, 220)}…` : plain,
      postId: answer.post_id,
      postTitle: answer.post_title,
      postType: answer.post_type,
      subject: {
        id: answer.subject_id,
        slug: answer.subject_slug,
        code: answer.subject_code,
        name: answer.subject_name,
      },
      isAccepted: Boolean(answer.is_accepted),
      isFacultyVerified: Boolean(answer.is_faculty_verified),
      correctCount: Number(answer.correct_count),
      createdAt:
        answer.created_at instanceof Date
          ? answer.created_at.toISOString()
          : new Date(answer.created_at ?? Date.now()).toISOString(),
    };
  });
}

/** Lightweight people search used by Explore. */
export async function searchPeople(db: Db, query: string, limit = 12): Promise<PublicUser[]> {
  const result = await db.query<UserRow>(
    `${USER_CONTEXT_SELECT}
     WHERE u.account_status = 'active'
       AND ($1 = '' OR u.display_name ILIKE $2 ESCAPE '\\' OR u.handle ILIKE $2 ESCAPE '\\')
     ORDER BY u.role = 'faculty' DESC, u.display_name ASC
     LIMIT $3`,
    [query, `%${escapeLike(query)}%`, Math.min(limit, 30)],
  );
  return result.rows.map(mapPublicUser);
}
