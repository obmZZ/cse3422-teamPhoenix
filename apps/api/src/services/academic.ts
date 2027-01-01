import type {
  AcademicSession,
  AcademicStructure,
  Department,
  Subject,
} from '@qonnect/shared';
import type { Db } from '../db/index.js';
import { escapeLike } from '../lib/sql.js';

type Numeric = number | string;

interface DepartmentRow {
  id: string;
  university_id: string;
  name: string;
  code: string;
  slug: string;
  description: string | null;
  subject_count?: Numeric;
}

interface SessionRow {
  id: string;
  university_id: string;
  name: string;
  term: string;
  year: number;
  is_current: boolean;
}

interface SubjectRow {
  id: string;
  slug: string;
  code: string;
  name: string;
  description: string | null;
  department_id: string;
  department_name: string;
  department_code: string;
  post_count?: Numeric;
  question_count?: Numeric;
}

function mapDepartment(row: DepartmentRow): Department {
  return {
    id: row.id,
    universityId: row.university_id,
    name: row.name,
    code: row.code,
    slug: row.slug,
    description: row.description,
    subjectCount: row.subject_count !== undefined ? Number(row.subject_count) : undefined,
  };
}

function mapSession(row: SessionRow): AcademicSession {
  return {
    id: row.id,
    universityId: row.university_id,
    name: row.name,
    term: row.term,
    year: Number(row.year),
    isCurrent: Boolean(row.is_current),
  };
}

function mapSubject(row: SubjectRow): Subject {
  return {
    id: row.id,
    slug: row.slug,
    code: row.code,
    name: row.name,
    description: row.description,
    department: {
      id: row.department_id,
      name: row.department_name,
      code: row.department_code,
    },
    postCount: Number(row.post_count ?? 0),
    questionCount: Number(row.question_count ?? 0),
  };
}

export async function listDepartments(db: Db): Promise<Department[]> {
  const result = await db.query<DepartmentRow>(
    `SELECT d.*,
       (SELECT COUNT(*)::int FROM subjects s WHERE s.department_id = d.id) AS subject_count
     FROM departments d
     ORDER BY d.name ASC`,
  );
  return result.rows.map(mapDepartment);
}

export async function listSessions(db: Db): Promise<AcademicSession[]> {
  const result = await db.query<SessionRow>(
    `SELECT * FROM academic_sessions
     ORDER BY is_current DESC, year DESC,
       CASE term WHEN 'Fall' THEN 3 WHEN 'Summer' THEN 2 ELSE 1 END DESC`,
  );
  return result.rows.map(mapSession);
}

/** Subject listing with engagement counts (two scalar subqueries, no N+1). */
export async function listSubjects(
  db: Db,
  options: { q?: string; department?: string; limit?: number } = {},
): Promise<Subject[]> {
  const q = options.q?.trim() ?? '';
  const department = options.department?.trim() ?? '';
  const result = await db.query<SubjectRow>(
    `SELECT
       s.id, s.slug, s.code, s.name, s.description,
       d.id AS department_id,
       d.name AS department_name,
       d.code AS department_code,
       (SELECT COUNT(*)::int FROM posts p
         WHERE p.subject_id = s.id AND p.status = 'published') AS post_count,
       (SELECT COUNT(*)::int FROM posts p
         WHERE p.subject_id = s.id AND p.status = 'published' AND p.type = 'question') AS question_count
     FROM subjects s
     JOIN departments d ON d.id = s.department_id
     WHERE ($1 = '' OR s.name ILIKE $2 ESCAPE '\\' OR s.code ILIKE $2 ESCAPE '\\' OR COALESCE(s.description, '') ILIKE $2 ESCAPE '\\')
       AND ($3 = '' OR d.slug = $3)
     ORDER BY post_count DESC, s.code ASC
     LIMIT $4`,
    [q, `%${escapeLike(q)}%`, department, Math.min(options.limit ?? 100, 200)],
  );
  return result.rows.map(mapSubject);
}

export async function getSubjectBySlug(db: Db, slug: string): Promise<Subject | null> {
  const result = await db.query<SubjectRow>(
    `SELECT
       s.id, s.slug, s.code, s.name, s.description,
       d.id AS department_id, d.name AS department_name, d.code AS department_code,
       (SELECT COUNT(*)::int FROM posts p
         WHERE p.subject_id = s.id AND p.status = 'published') AS post_count,
       (SELECT COUNT(*)::int FROM posts p
         WHERE p.subject_id = s.id AND p.status = 'published' AND p.type = 'question') AS question_count
     FROM subjects s
     JOIN departments d ON d.id = s.department_id
     WHERE s.slug = $1
     LIMIT 1`,
    [slug],
  );
  return result.rows[0] ? mapSubject(result.rows[0]) : null;
}

/** Everything registration and the academic hub need in one request. */
export async function getAcademicStructure(db: Db): Promise<AcademicStructure> {
  const university = await db.query<{ id: string; name: string; slug: string }>(
    `SELECT id, name, slug FROM universities WHERE slug = 'uiu' LIMIT 1`,
  );
  const header = university.rows[0];
  if (!header) throw new Error('UIU university record is missing. Run the seed script.');

  const [departments, sessions, subjects] = await Promise.all([
    listDepartments(db),
    listSessions(db),
    listSubjects(db),
  ]);

  return { university: header, departments, sessions, subjects };
}
