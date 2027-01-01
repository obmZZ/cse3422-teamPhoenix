import type { AccountStatus, CurrentUser, FacultyStatus, PublicUser, UserRole } from '@qonnect/shared';

/** Date values can arrive as Date (pg) or string (PGlite) depending on driver. */
export type DateLike = Date | string | null;

export interface UserRow {
  id: string;
  university_id: string;
  email: string;
  password_hash: string;
  display_name: string;
  handle: string;
  student_id: string | null;
  role: UserRole;
  account_status: AccountStatus;
  faculty_status: FacultyStatus;
  department_id: string | null;
  academic_session_id: string | null;
  bio: string | null;
  email_verified_at: DateLike;
  last_login_at: DateLike;
  created_at: DateLike;
  updated_at: DateLike;
  department_name?: string | null;
  department_code?: string | null;
  session_name?: string | null;
  session_term?: string | null;
  session_year?: number | null;
  unread_count?: number | string | null;
}

export interface AuthorRow {
  author_id: string;
  author_handle: string;
  author_display_name: string;
  author_role: UserRole;
  author_faculty_status: FacultyStatus;
}

export function toIso(value: DateLike): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function initialsFor(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function permissionsFor(user: {
  role: UserRole;
  account_status: AccountStatus;
  faculty_status: FacultyStatus;
}) {
  const active = user.account_status === 'active';
  return {
    canParticipate: active,
    canModerate: active && (user.role === 'admin' || user.role === 'moderator'),
    canAdminister: active && user.role === 'admin',
    canFacultyVerify: active && user.role === 'faculty' && user.faculty_status === 'approved',
  };
}

export function mapPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.display_name,
    role: row.role,
    facultyStatus: row.faculty_status,
    bio: row.bio,
    department:
      row.department_id && row.department_name && row.department_code
        ? { id: row.department_id, name: row.department_name, code: row.department_code }
        : null,
    academicSession:
      row.academic_session_id && row.session_name && row.session_term && row.session_year
        ? {
            id: row.academic_session_id,
            name: row.session_name,
            term: row.session_term,
            year: row.session_year,
          }
        : null,
    joinedAt: toIso(row.created_at) ?? new Date().toISOString(),
  };
}

export function mapCurrentUser(row: UserRow): CurrentUser {
  return {
    ...mapPublicUser(row),
    universityId: row.university_id,
    email: row.email,
    // Student IDs are private by default. This DTO is only returned to the
    // signed-in owner (and admins use a separate review endpoint).
    studentId: row.student_id,
    accountStatus: row.account_status,
    emailVerified: Boolean(row.email_verified_at),
    permissions: permissionsFor(row),
    unreadNotifications: Number(row.unread_count ?? 0),
  };
}

export function mapAuthor(row: AuthorRow) {
  return {
    id: row.author_id,
    handle: row.author_handle,
    displayName: row.author_display_name,
    role: row.author_role,
    facultyStatus: row.author_faculty_status,
  };
}

/**
 * Shared SELECT used by session auth, profile reads, and admin reviews. The
 * unread notification count avoids a second round-trip for the app shell.
 */
export const USER_CONTEXT_SELECT = `
  SELECT
    u.*,
    d.name AS department_name,
    d.code AS department_code,
    s.name AS session_name,
    s.term AS session_term,
    s.year AS session_year,
    (SELECT COUNT(*)::int FROM notifications n
      WHERE n.user_id = u.id AND n.is_read = FALSE) AS unread_count
  FROM users u
  LEFT JOIN departments d ON d.id = u.department_id
  LEFT JOIN academic_sessions s ON s.id = u.academic_session_id
`;

export function hasFacultyBadge(user: { role: UserRole; faculty_status: FacultyStatus }): boolean {
  return user.role === 'faculty' && user.faculty_status === 'approved';
}
